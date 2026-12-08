// A window the Dart side declines (onCreateWindow returning false) is
// dropped on every platform: its decline path loads nothing into the parent.
//
// Rung 5 (a test over source text): each platform's callback is a closure
// whose body no type describes. Upstream's iOS, macOS and Linux bodies loaded
// the window's request into the parent webview, so a handler that refused a
// window (WebSpace's blocked cross-domain hop, an intent it resolved itself)
// had the platform navigate the parent anyway (webspace_app NESTED-011,
// EXT-009).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, stripComments } from './settings_seam.mjs';

const apple = (p) =>
  `flutter_inappwebview_${p}/${p}/flutter_inappwebview_${p}/Sources/flutter_inappwebview_${p}/InAppWebView/InAppWebView.swift`;

// Each platform's file, where its window callback starts, and where in that
// its decline body opens.
export const declines = {
  android: {
    file: 'flutter_inappwebview_android/android/src/main/java/com/pichillilorenzo/flutter_inappwebview_android/webview/in_app_webview/InAppWebViewChromeClient.java',
    from: /public boolean onCreateWindow\(/,
    body: /public void defaultBehaviour\([^)]*\)\s*\{/,
  },
  ios: {
    file: apple('ios'),
    from: /createWebViewWith configuration: WKWebViewConfiguration/,
    body: /callback\.defaultBehaviour = \{/,
  },
  macos: {
    file: apple('macos'),
    from: /createWebViewWith configuration: WKWebViewConfiguration/,
    body: /callback\.defaultBehaviour = \{/,
  },
  linux: {
    file: 'flutter_inappwebview_linux/linux/in_app_webview/in_app_webview.cc',
    from: /WebKitWebView\* InAppWebView::OnCreateWebView\(/,
    body: /callback->defaultBehaviour = \[[^\]]*\]\([^)]*\)\s*\{/,
  },
};

// A call that loads a request or a URL into a webview.
const loads = /\bloadUrl\s*\(|\bloadRequest\s*\(|\bwebkit_web_view_load_\w+\s*\(|\.load\s*\(/;

function bodyFrom(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error('unbalanced');
}

export function declineBody(src, { from, body }) {
  const code = stripComments(src);
  const start = code.search(from);
  assert.ok(start >= 0, `no window callback matches ${from}`);
  const m = body.exec(code.slice(start));
  assert.ok(m, `no decline body matches ${body}`);
  return bodyFrom(code, start + m.index + m[0].length - 1);
}

const read = (platform) => readFileSync(join(root, declines[platform].file), 'utf8');

export const loading = (sources) =>
  Object.keys(declines).filter((p) => loads.test(declineBody(sources[p], declines[p])));

const tree = () => Object.fromEntries(Object.keys(declines).map((p) => [p, read(p)]));

test('no platform loads a declined window into its parent', () => {
  assert.deepEqual(loading(tree()), []);
});

// Upstream's bodies, put back one platform at a time in its window callback.
const after = (platform, pattern, line) => (src) => {
  const start = src.search(declines[platform].from);
  return src.slice(0, start) + src.slice(start).replace(pattern, `$1${line}\n`);
};
const upstream = {
  ios: after('ios', /(callback\.defaultBehaviour = \{[^\n]*\n)/,
    '            self?.loadUrl(urlRequest: navigationAction.request, allowingReadAccessTo: nil)'),
  macos: after('macos', /(callback\.defaultBehaviour = \{[^\n]*\n)/,
    '            self?.loadUrl(urlRequest: navigationAction.request, allowingReadAccessTo: nil)'),
  linux: after('linux', /(callback->defaultBehaviour = \[[^\]]*\]\([^)]*\) \{\n)/,
    '    webkit_web_view_load_uri(parentWebview, captured_url.c_str());'),
  android: after('android', /(public void defaultBehaviour\(@Nullable Boolean handledByClient\) \{\n)/,
    '          view.loadUrl(url);'),
};

for (const [platform, plant] of Object.entries(upstream)) {
  test(`caught: ${platform} loading the declined window into the parent`, () => {
    const sources = tree();
    const planted = plant(sources[platform]);
    assert.notEqual(planted, sources[platform], 'the planted load must be inserted');
    assert.deepEqual(loading({ ...sources, [platform]: planted }), [platform]);
  });
}
