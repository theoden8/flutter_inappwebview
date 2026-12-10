#include "container_session_cache.h"

#include <system_error>

#include "proxy_manager.h"
#include "utils/log.h"
#include "utils/util.h"

namespace flutter_inappwebview_plugin {

std::unordered_map<std::string, WebKitNetworkSession*>&
container_session_cache() {
  static std::unordered_map<std::string, WebKitNetworkSession*> cache;
  return cache;
}

// [WebSpace fork patch] Containers live under the app's own ID, as the
// credential database, the content rule lists and the content filters do:
// $XDG_DATA_HOME/flutter_inappwebview/<app-id>/containers and the same under
// $XDG_CACHE_HOME. Upstream's roots had no app ID, so every app on the plugin
// shared one folder: two apps naming a container alike shared its cookies and
// storage, and nothing could remove one app's sites. Containers made before
// this are moved in by adopt_legacy_container, one id at a time.
std::filesystem::path container_data_root() {
  return std::filesystem::path(g_get_user_data_dir()) / "flutter_inappwebview" /
         resolve_application_id_sanitized() / "containers";
}

std::filesystem::path container_cache_root() {
  return std::filesystem::path(g_get_user_cache_dir()) /
         "flutter_inappwebview" / resolve_application_id_sanitized() /
         "containers";
}

// [WebSpace fork patch] Moves a container made before the app-ID roots
// out of the shared flutter_inappwebview/containers folders into this
// app's, so its sites keep their cookies and storage. The plugin cannot
// tell which app made a container, so the first app to ask for an id takes
// it. Nothing is moved over a container the app already has, and a move
// that fails (another filesystem) leaves the old one where it was.
void adopt_legacy_container(const std::string& id) {
  if (id.empty() || id == "." || id == ".." ||
      id.find('/') != std::string::npos) {
    return;
  }
  const std::filesystem::path roots[][2] = {
      {std::filesystem::path(g_get_user_data_dir()) / "flutter_inappwebview" /
           "containers",
       container_data_root()},
      {std::filesystem::path(g_get_user_cache_dir()) / "flutter_inappwebview" /
           "containers",
       container_cache_root()},
  };
  for (const auto& [legacy_root, root] : roots) {
    std::error_code ec;
    const auto from = legacy_root / id;
    const auto to = root / id;
    if (!std::filesystem::is_directory(from, ec) ||
        std::filesystem::exists(to, ec)) {
      continue;
    }
    std::filesystem::create_directories(root, ec);
    std::filesystem::rename(from, to, ec);
    if (ec) {
      errorLog("ContainerSessionCache: cannot move " + from.string() + " to " +
               to.string() + ": " + ec.message());
      continue;
    }
    // The shared folder goes once its last container has moved.
    std::filesystem::remove(legacy_root, ec);
  }
}

WebKitNetworkSession* get_or_create_container_session(const std::string& id) {
  auto& cache = container_session_cache();
  auto it = cache.find(id);
  if (it != cache.end()) return it->second;

  adopt_legacy_container(id);

  const auto data_dir = container_data_root() / id / "data";
  const auto cache_dir = container_cache_root() / id / "cache";
  std::error_code ec;
  std::filesystem::create_directories(data_dir, ec);
  std::filesystem::create_directories(cache_dir, ec);

  WebKitNetworkSession* session =
      webkit_network_session_new(data_dir.c_str(), cache_dir.c_str());
  if (session == nullptr) return nullptr;

  // A fresh session starts in WEBKIT_NETWORK_PROXY_MODE_DEFAULT (system
  // proxy), and ProxyManager only reaches the sessions cached when
  // setProxyOverride ran. This session is created lazily, the first time a
  // WebView joins this container, so it picks its proxy up here.
  //
  // The container's own pin wins over the process-wide override: a site that
  // chose a proxy gets that proxy, and only a site that chose none follows
  // the global one.
  apply_container_proxy(id, session);

  // The cache holds the canonical reference. Each call site that uses
  // the returned session takes its own ref via g_object_new's
  // "network-session" property handling.
  cache.emplace(id, session);
  return session;
}

}  // namespace flutter_inappwebview_plugin
