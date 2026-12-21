#ifndef FLUTTER_INAPPWEBVIEW_PLUGIN_DOWNLOAD_START_RESPONSE_H_
#define FLUTTER_INAPPWEBVIEW_PLUGIN_DOWNLOAD_START_RESPONSE_H_

#include <flutter_linux/flutter_linux.h>

#include <optional>
#include <string>

namespace flutter_inappwebview_plugin {

enum class DownloadStartResponseAction { CANCEL = 0 };

class DownloadStartResponse {
 public:
  std::optional<DownloadStartResponseAction> action;
  std::optional<std::string> resultFilePath;

  DownloadStartResponse();
  DownloadStartResponse(FlValue* map);
  ~DownloadStartResponse() = default;

  // [WebSpace fork patch] Where WebKit writes the download: the path the
  // answer names, or none when it names none or cancels.
  std::optional<std::string> keptAt() const;
};

}  // namespace flutter_inappwebview_plugin

#endif  // FLUTTER_INAPPWEBVIEW_PLUGIN_DOWNLOAD_START_RESPONSE_H_
