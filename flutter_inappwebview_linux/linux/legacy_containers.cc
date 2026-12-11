#include "legacy_containers.h"

#include <system_error>

namespace flutter_inappwebview_plugin {

namespace fs = std::filesystem;

bool is_plain_container_id(const std::string& id) {
  return !id.empty() && id != "." && id != ".." &&
         id.find('/') == std::string::npos && id.find('\0') == std::string::npos;
}

LegacyMove move_legacy_container(const fs::path& legacy_root,
                                 const fs::path& root,
                                 const std::string& id,
                                 std::string& error) {
  if (!is_plain_container_id(id)) return LegacyMove::none;
  const fs::path from = legacy_root / id;
  const fs::path to = root / id;
  std::error_code ec;
  if (!fs::is_directory(fs::symlink_status(from, ec))) return LegacyMove::none;
  if (fs::exists(fs::symlink_status(to, ec))) return LegacyMove::kept_both;

  fs::create_directories(root, ec);
  if (ec) {
    error = "cannot create " + root.string() + ": " + ec.message();
    return LegacyMove::failed;
  }
  fs::rename(from, to, ec);
  if (ec == std::errc::cross_device_link) {
    // XDG_DATA_HOME on another file system than it was: copy, then remove.
    ec.clear();
    fs::copy(from, to, fs::copy_options::recursive | fs::copy_options::copy_symlinks, ec);
    if (ec) {
      error = "cannot copy " + from.string() + " to " + to.string() + ": " + ec.message();
      std::error_code undo;
      fs::remove_all(to, undo);
      return LegacyMove::failed;
    }
    fs::remove_all(from, ec);
    if (ec) {
      error = "copied " + from.string() + " but cannot remove it: " + ec.message();
      return LegacyMove::moved;
    }
  } else if (ec) {
    error = "cannot move " + from.string() + " to " + to.string() + ": " + ec.message();
    return LegacyMove::failed;
  }

  // Fails while another container is still there, which is expected.
  std::error_code not_empty;
  fs::remove(legacy_root, not_empty);
  return LegacyMove::moved;
}

}  // namespace flutter_inappwebview_plugin
