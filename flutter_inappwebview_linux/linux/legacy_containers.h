#ifndef FLUTTER_INAPPWEBVIEW_PLUGIN_LEGACY_CONTAINERS_H_
#define FLUTTER_INAPPWEBVIEW_PLUGIN_LEGACY_CONTAINERS_H_

#include <filesystem>
#include <string>

namespace flutter_inappwebview_plugin {

// Containers were once kept in one folder every app on the plugin shared,
// <root>/flutter_inappwebview/containers/<id>, before they moved under the
// app's own ID. The plugin cannot tell which of those an app made, so a
// container moves to the app's folder only when the app names its ID.
enum class LegacyMove {
  // Nothing at the old path for this ID.
  none,
  // Moved to the app's folder.
  moved,
  // The app's folder already holds this ID; the old copy was left in place.
  kept_both,
  // The move failed; `error` says why and the old copy is untouched.
  failed,
};

// Whether `id` names one folder and nothing above it: no separator, not
// "." or "..".
bool is_plain_container_id(const std::string& id);

// Moves `legacy_root`/`id` to `root`/`id`, and removes `legacy_root` once
// nothing is left in it.
LegacyMove move_legacy_container(const std::filesystem::path& legacy_root,
                                 const std::filesystem::path& root,
                                 const std::string& id,
                                 std::string& error);

}  // namespace flutter_inappwebview_plugin

#endif  // FLUTTER_INAPPWEBVIEW_PLUGIN_LEGACY_CONTAINERS_H_
