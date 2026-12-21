#include "download_manager.h"

#include <cstring>
#include <utility>

#include "in_app_webview/webview_channel_delegate.h"
#include "plugin_instance.h"
#include "types/download_start_request.h"
#include "types/download_start_response.h"
#include "utils/flutter.h"
#include "utils/log.h"

namespace flutter_inappwebview_plugin {

namespace {
// At most four progress reports a second for one download.
constexpr gint64 kReportInterval = G_USEC_PER_SEC / 4;
}  // namespace

DownloadManager::DownloadManager(PluginInstance* plugin)
    : ChannelDelegate(plugin->messenger(), METHOD_CHANNEL_NAME) {}

DownloadManager::~DownloadManager() {
  *alive_ = false;
  for (auto& [download, entry] : kept_) {
    g_signal_handlers_disconnect_by_data(download, this);
    webkit_download_cancel(download);
    g_object_unref(download);
  }
  kept_.clear();
}

void DownloadManager::HandleMethodCall(FlMethodCall* method_call) {
  const gchar* method = fl_method_call_get_name(method_call);
  FlValue* args = fl_method_call_get_args(method_call);

  if (strcmp(method, "cancel") == 0) {
    std::string path = get_fl_map_value<std::string>(args, "path", "");
    for (auto& [download, entry] : kept_) {
      const std::string* kept = pathOf(entry);
      if (kept != nullptr && *kept == path) {
        webkit_download_cancel(download);
        fl_method_call_respond_success(method_call, fl_value_new_bool(TRUE), nullptr);
        return;
      }
    }
    fl_method_call_respond_success(method_call, fl_value_new_bool(FALSE), nullptr);
  } else {
    fl_method_call_respond_not_implemented(method_call, nullptr);
  }
}

void DownloadManager::adopt(WebKitDownload* download, const WebViewChannelDelegate& asker) {
  g_object_ref(download);
  kept_[download] = Kept{};
  g_signal_connect(download, "decide-destination", G_CALLBACK(OnDecideDestination), this);
  g_signal_connect(download, "received-data", G_CALLBACK(OnReceivedData), this);
  g_signal_connect(download, "failed", G_CALLBACK(OnFailed), this);
  g_signal_connect(download, "finished", G_CALLBACK(OnFinished), this);

  auto callback = std::make_unique<WebViewChannelDelegate::DownloadStartCallback>();
  std::weak_ptr<bool> alive = alive_;
  callback->nonNullSuccess = [this, alive, download](DownloadStartResponse response) -> bool {
    if (!alive.expired()) {
      answered(download, response.keptAt());
    }
    return false;
  };
  callback->defaultBehaviour = [this, alive, download](const std::optional<DownloadStartResponse>&) {
    if (!alive.expired()) {
      answered(download, std::nullopt);
    }
  };
  callback->error = [this, alive, download](const std::string& code, const std::string& message) {
    debugLog("Error in onDownloadStarting: " + code + " - " + message);
    if (!alive.expired()) {
      answered(download, std::nullopt);
    }
  };
  asker.onDownloadStarting(std::make_unique<DownloadStartRequest>(download), std::move(callback));
}

void DownloadManager::answered(WebKitDownload* download, std::optional<std::string> path) {
  auto it = kept_.find(download);
  if (it == kept_.end() || it->second.answer.has_value()) {
    return;
  }
  for (const auto& [other, entry] : kept_) {
    const std::string* taken = pathOf(entry);
    if (path.has_value() && taken != nullptr && *taken == *path) {
      path.reset();  // two downloads never share a destination
      break;
    }
  }
  it->second.answer.emplace(std::move(path));
  // A cancel needs no destination; a path waits for WebKit to ask for one.
  if (!it->second.answer->has_value() || it->second.destinationAsked) {
    place(download, it->second);
  }
}

void DownloadManager::place(WebKitDownload* download, const Kept& entry) {
  const std::string* path = pathOf(entry);
  if (path != nullptr) {
    webkit_download_set_destination(download, path->c_str());
  } else {
    webkit_download_cancel(download);
  }
}

const std::string* DownloadManager::pathOf(const Kept& entry) const {
  if (!entry.answer.has_value() || !entry.answer->has_value()) {
    return nullptr;
  }
  return &entry.answer->value();
}

void DownloadManager::forget(WebKitDownload* download) {
  auto it = kept_.find(download);
  if (it == kept_.end()) {
    return;
  }
  g_signal_handlers_disconnect_by_data(download, this);
  kept_.erase(it);
  g_object_unref(download);
}

gboolean DownloadManager::OnDecideDestination(WebKitDownload* download, gchar*,
                                              gpointer user_data) {
  auto* self = static_cast<DownloadManager*>(user_data);
  auto it = self->kept_.find(download);
  if (it == self->kept_.end()) {
    return FALSE;
  }
  it->second.destinationAsked = true;
  // Since WPE 2.40 the destination may be set later: WebKit holds the
  // download until the app has answered.
  if (it->second.answer.has_value()) {
    self->place(download, it->second);
  }
  return TRUE;
}

void DownloadManager::OnReceivedData(WebKitDownload* download, guint64 data_length,
                                     gpointer user_data) {
  auto* self = static_cast<DownloadManager*>(user_data);
  auto it = self->kept_.find(download);
  if (it == self->kept_.end()) {
    return;
  }
  Kept& entry = it->second;
  entry.received += data_length;
  const std::string* path = self->pathOf(entry);
  gint64 now = g_get_monotonic_time();
  if (path == nullptr || now - entry.reportedAt < kReportInterval) {
    return;
  }
  entry.reportedAt = now;
  WebKitURIResponse* response = webkit_download_get_response(download);
  guint64 total = response != nullptr ? webkit_uri_response_get_content_length(response) : 0;
  g_autoptr(FlValue) args = to_fl_map({
      {"path", make_fl_value(*path)},
      {"bytesReceived", make_fl_value(static_cast<int64_t>(entry.received))},
      {"bytesTotal", total > 0 ? make_fl_value(static_cast<int64_t>(total)) : make_fl_value()},
  });
  self->invokeMethod("onProgress", args);
}

void DownloadManager::OnFailed(WebKitDownload* download, GError* error, gpointer user_data) {
  auto* self = static_cast<DownloadManager*>(user_data);
  auto it = self->kept_.find(download);
  if (it == self->kept_.end()) {
    return;
  }
  it->second.failed = true;
  const std::string* path = self->pathOf(it->second);
  if (path == nullptr) {
    return;
  }
  bool cancelled = g_error_matches(error, WEBKIT_DOWNLOAD_ERROR,
                                   WEBKIT_DOWNLOAD_ERROR_CANCELLED_BY_USER);
  g_autoptr(FlValue) args = to_fl_map({
      {"path", make_fl_value(*path)},
      {"message", make_fl_value(std::string(error != nullptr ? error->message : ""))},
      {"cancelled", make_fl_value(cancelled)},
  });
  self->invokeMethod("onFailed", args);
}

void DownloadManager::OnFinished(WebKitDownload* download, gpointer user_data) {
  auto* self = static_cast<DownloadManager*>(user_data);
  auto it = self->kept_.find(download);
  if (it == self->kept_.end()) {
    return;
  }
  const std::string* path = self->pathOf(it->second);
  if (!it->second.failed && path != nullptr) {
    g_autoptr(FlValue) args = to_fl_map({{"path", make_fl_value(*path)}});
    self->invokeMethod("onFinished", args);
  }
  self->forget(download);
}

}  // namespace flutter_inappwebview_plugin
