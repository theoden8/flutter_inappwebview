#ifndef FLUTTER_INAPPWEBVIEW_PLUGIN_DOWNLOAD_MANAGER_H_
#define FLUTTER_INAPPWEBVIEW_PLUGIN_DOWNLOAD_MANAGER_H_

#include <flutter_linux/flutter_linux.h>
#include <wpe/webkit.h>

#include <memory>
#include <optional>
#include <string>
#include <unordered_map>

#include "types/channel_delegate.h"

namespace flutter_inappwebview_plugin {

class PluginInstance;
class WebViewChannelDelegate;

/**
 * [WebSpace fork patch] A download WebKit keeps instead of cancelling.
 *
 * The webview that started a download hands it here. The app's
 * onDownloadStarting answer decides it: a DownloadStartResponse with a
 * resultFilePath (and no CANCEL action) lets WebKit write the file there,
 * in the webview's own network session, so the download carries the page's
 * own request, cookies and proxy; anything else cancels it, as upstream did.
 *
 * The download is the plugin's, not the webview's: it outlives the webview
 * that started it, and its progress and end are reported on this channel,
 * keyed by the destination path the app chose.
 */
class DownloadManager : public ChannelDelegate {
 public:
  static constexpr const char* METHOD_CHANNEL_NAME =
      "com.pichillilorenzo/flutter_inappwebview_downloads";

  explicit DownloadManager(PluginInstance* plugin);
  ~DownloadManager() override;

  void HandleMethodCall(FlMethodCall* method_call) override;

  /// Takes a download a webview started and asks the app, through that
  /// webview's channel, where to keep it.
  void adopt(WebKitDownload* download, const WebViewChannelDelegate& asker);

 private:
  struct Kept {
    // Set once the app has answered; empty when the answer cancels.
    std::optional<std::optional<std::string>> answer;
    bool destinationAsked = false;
    bool failed = false;
    guint64 received = 0;
    gint64 reportedAt = 0;
  };

  std::unordered_map<WebKitDownload*, Kept> kept_;
  std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);

  void answered(WebKitDownload* download, std::optional<std::string> path);
  void place(WebKitDownload* download, const Kept& entry);
  void forget(WebKitDownload* download);
  const std::string* pathOf(const Kept& entry) const;

  static gboolean OnDecideDestination(WebKitDownload* download, gchar* suggested_filename,
                                      gpointer user_data);
  static void OnReceivedData(WebKitDownload* download, guint64 data_length, gpointer user_data);
  static void OnFailed(WebKitDownload* download, GError* error, gpointer user_data);
  static void OnFinished(WebKitDownload* download, gpointer user_data);
};

}  // namespace flutter_inappwebview_plugin

#endif  // FLUTTER_INAPPWEBVIEW_PLUGIN_DOWNLOAD_MANAGER_H_
