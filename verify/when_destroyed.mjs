// What webspace's model of the process-wide proxy rule (formal/process_route.tla,
// PROXY-008) takes of the fork: `whenWebViewDestroyed` answers only once no
// native view with that id is left (its Gone), and every disposed view gets
// there. Read from source; that the engine has stopped sending by then needs a
// device.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bodyAfter, root, stripComments } from './settings_seam.mjs';

export const files = {
  android: 'flutter_inappwebview_android/android/src/main/java/com/pichillilorenzo/flutter_inappwebview_android/webview/in_app_webview/InAppWebView.java',
  androidManager: 'flutter_inappwebview_android/android/src/main/java/com/pichillilorenzo/flutter_inappwebview_android/webview/InAppWebViewManager.java',
  linux: 'flutter_inappwebview_linux/linux/in_app_webview/in_app_webview_manager.cc',
};

export const read = (dir = root) =>
  Object.fromEntries(Object.entries(files).map(([p, f]) => [p, stripComments(readFileSync(join(dir, f), 'utf8'))]));

const before = (body, a, b) => {
  const i = body.indexOf(a);
  const j = body.indexOf(b);
  return i >= 0 && j >= 0 && i < j;
};

// Each obligation: [name, holds(src)], so a broken one names itself.
export const obligations = {
  android: [
    ['answers at once only when no view is live or being disposed', (s) =>
      /if\s*\(\s*!DESTROYING\.contains\(id\)\s*&&\s*findById\(id\)\s*==\s*null\s*\)\s*\{\s*result\.success\(true\);\s*return;/
        .test(bodyAfter(s, 'public static void whenDestroyed('))],
    ['dispose marks the view destroying before it leaves the live set', (s) =>
      before(bodyAfter(s, 'public void dispose('), 'DESTROYING.add(id)', 'LIVE_WEB_VIEWS.remove(id)')],
    ['waiters are answered after the view is destroyed', (s) =>
      before(bodyAfter(s, 'public void destroy('), 'super.destroy()', 'DESTROY_WAITERS.remove(id)')],
    ['only whenDestroyed and destroy touch the waiters', (s) =>
      (s.match(/DESTROY_WAITERS\.\w+\(/g) ?? []).length === 3],
    ['the dispose client reaches destroy when about:blank loads or the renderer goes', (s) => {
      const d = bodyAfter(s, 'public void dispose(');
      return /onPageFinished\([^)]*\)\s*\{\s*destroy\(\);/.test(d)
        && /onRenderProcessGone\([^)]*\)\s*\{\s*destroy\(\);/.test(d);
    }],
  ],
  androidManager: [
    ['the channel call goes to whenDestroyed, answered at once only with no id', (s) =>
      /case\s+"whenWebViewDestroyed"\s*:\s*\{\s*Object\s+id\s*=\s*call\.argument\("id"\);\s*if\s*\(\s*id\s*==\s*null\s*\)\s*\{\s*result\.success\(true\);\s*\}\s*else\s*\{\s*InAppWebView\.whenDestroyed\(id,\s*result\);/
        .test(s)],
  ],
  linux: [
    ['answers at once only when no view has the id', (s) =>
      /if\s*\(\s*!idOpt\.has_value\(\)\s*\|\|\s*platform_views_\.find\(idOpt\.value\(\)\)\s*==\s*platform_views_\.end\(\)\s*\)/
        .test(s.slice(s.indexOf('"whenWebViewDestroyed"')))],
    ['waiters are answered after the view is erased', (s) => {
      const d = bodyAfter(s, 'void InAppWebViewManager::DisposeWebView(');
      return d.indexOf('RespondDestroyed(') > d.lastIndexOf('platform_views_.erase(it)');
    }],
    ['waiters still parked when the manager goes are answered', (s) =>
      /for\s*\(\s*FlMethodCall\*\s*call\s*:\s*entry\.second\s*\)\s*\{[^}]*respond_success/
        .test(bodyAfter(s, 'InAppWebViewManager::~InAppWebViewManager('))],
  ],
};

export const broken = (srcs) =>
  Object.entries(obligations).flatMap(([p, list]) => list.filter(([, holds]) => !holds(srcs[p])).map(([n]) => `${p}: ${n}`));
