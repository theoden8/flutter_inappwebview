// The iOS and macOS JS bridge after dispose: WebKit rejects the message a
// page still sends (a blur as the view leaves its window, a console line),
// and the bridge must answer that rejection itself; otherwise every disposal
// reports an unhandledrejection to the page (upstream #2940).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { root } from './settings_seam.mjs';
import { swiftScript } from './swift_js.mjs';

const platforms = {
  ios: 'flutter_inappwebview_ios/ios/flutter_inappwebview_ios/Sources/flutter_inappwebview_ios/PluginScriptsJS/JavaScriptBridgeJS.swift',
  macos: 'flutter_inappwebview_macos/macos/flutter_inappwebview_macos/Sources/flutter_inappwebview_macos/PluginScriptsJS/JavaScriptBridgeJS.swift',
};

const values = {
  'get_JAVASCRIPT_BRIDGE_NAME()': 'flutter_inappwebview',
  'WebMessageChannelJS.WEB_MESSAGE_CHANNELS_VARIABLE_NAME()': 'window._flutter_inappwebview_webMessageChannels',
  VAR_JAVASCRIPT_BRIDGE_BRIDGE_SECRET: 'secret',
  'WindowIdJS.WINDOW_ID_VARIABLE_JS_SOURCE()': 'window._flutter_inappwebview_windowId',
  // Scripts of their own appended after the bridge; callHandler uses neither.
  'WebMessageListenerJS.WEB_MESSAGE_LISTENER_JS_SOURCE()': '',
  'UTIL_JS_SOURCE()': '',
};

const script = (platform) => swiftScript(join(root, platforms[platform]), 'JAVASCRIPT_BRIDGE_JS_SOURCE', values);

function afterDispose(source) {
  const r = spawnSync(process.execPath, [join(root, 'verify/apple_bridge_run.mjs')], {
    input: source,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

for (const platform of Object.keys(platforms)) {
  test(`${platform}: callHandler after dispose leaves no unhandled rejection and no pending entry`, () => {
    assert.deepEqual(afterDispose(script(platform)), { unhandled: 0, pending: [] });
  });
}

test('caught: postMessage\'s promise left unanswered (#2940)', () => {
  const unanswered = script('ios').replace(
    /if \(_postMessageResult != null[\s\S]*?\n {20}\}\n/,
    '',
  );
  assert.notEqual(unanswered, script('ios'), "the plant's anchor is gone");
  assert.equal(afterDispose(unanswered).unhandled, 1);
});
