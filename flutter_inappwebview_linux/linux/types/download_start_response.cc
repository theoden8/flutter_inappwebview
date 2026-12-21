#include "download_start_response.h"

#include "../utils/flutter.h"

namespace flutter_inappwebview_plugin {

// === DownloadStartResponse ===

DownloadStartResponse::DownloadStartResponse() {}

DownloadStartResponse::DownloadStartResponse(FlValue* map) {
  if (map == nullptr || fl_value_get_type(map) != FL_VALUE_TYPE_MAP) {
    return;
  }

  auto actionInt = get_optional_fl_map_value<int64_t>(map, "action");
  if (actionInt.has_value()) {
    action = static_cast<DownloadStartResponseAction>(actionInt.value());
  }

  resultFilePath = get_optional_fl_map_value<std::string>(map, "resultFilePath");
}

std::optional<std::string> DownloadStartResponse::keptAt() const {
  if (action == DownloadStartResponseAction::CANCEL || !resultFilePath.has_value() ||
      resultFilePath->empty()) {
    return std::nullopt;
  }
  return resultFilePath;
}

}  // namespace flutter_inappwebview_plugin
