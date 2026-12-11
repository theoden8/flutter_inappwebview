#ifndef FLUTTER_INAPPWEBVIEW_PLUGIN_CONTAINER_SESSION_CACHE_H_
#define FLUTTER_INAPPWEBVIEW_PLUGIN_CONTAINER_SESSION_CACHE_H_

#include <wpe/webkit.h>

#include <filesystem>
#include <string>
#include <unordered_map>

namespace flutter_inappwebview_plugin {

// Process-wide cache of WebKitNetworkSessions keyed by containerId.
//
// Each cached entry holds an extra g_object_ref so the session
// survives a WebView teardown (joining → disposing → re-joining the
// same container would otherwise abort with a thread-join error
// inside libwebkit). The cache is intentionally never released —
// sessions are cheap and the OS reclaims them on process exit.
//
// On-disk layout (created lazily by GetOrCreateContainerSession):
//   <XDG_DATA_HOME>/flutter_inappwebview/<app-id>/containers/<id>/data
//   <XDG_CACHE_HOME>/flutter_inappwebview/<app-id>/containers/<id>/cache
// A container still in the folder every app once shared,
// flutter_inappwebview/containers/<id>, moves here the first time the app
// names it (adopt_legacy_container).
//
// Honored on WPE WebKit 2.40+ (where webkit_network_session_new
// exists). On older WPE the function is unavailable and the caller
// is expected to fall back to the default session.
//
// Three callers consume this:
//   - InAppWebView::InitWebView (joins a WebView to a container)
//   - ProxyManager (fans setProxyOverride / clearProxyOverride out
//     to every container session as well as the default one, so
//     contained sites don't silently bypass a process-wide proxy)
//   - cookie_manager (looks up a session via the WebView's
//     containerId for webViewId-scoped cookie ops)

std::unordered_map<std::string, WebKitNetworkSession*>&
container_session_cache();

std::filesystem::path container_data_root();
std::filesystem::path container_cache_root();

// The folder every app on the plugin shared before containers moved under
// the app's ID.
std::filesystem::path legacy_container_data_root();
std::filesystem::path legacy_container_cache_root();

// Moves container `id` out of the shared folder into the app's own, data and
// cache, unless the app's folder already holds it. Run before any use of the
// container's folders, so the app reads what it stored before the move.
void adopt_legacy_container(const std::string& id);

// Returns the cached session for `id`, creating it (and the data /
// cache directories) on first call. Returns nullptr if the runtime
// libwebkit doesn't expose webkit_network_session_new.
//
// A newly created session inherits the active process-wide proxy
// override (apply_active_proxy_override): ProxyManager's fan-out can
// only reach the sessions that exist at the time of the call, and this
// one may well be created after it.
WebKitNetworkSession* get_or_create_container_session(const std::string& id);

}  // namespace flutter_inappwebview_plugin

#endif  // FLUTTER_INAPPWEBVIEW_PLUGIN_CONTAINER_SESSION_CACHE_H_
