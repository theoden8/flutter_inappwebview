import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './settings_seam.mjs';
import { readPackage, seam, all } from './method_channels.mjs';

const debt = readFileSync(join(root, 'verify/method_channels_debt.tsv'), 'utf8')
  .split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t').slice(0, 3).join('\t'));

test('every channel call has an answer, but the listed debt', () => {
  assert.deepEqual(all().sort(), [...debt].sort());
});

// One edit to one source of a platform package, for a mistake the seam must report.
function planted(platform, fileEnd, from, to) {
  const pkg = readPackage(platform);
  const side = /\.dart$/.test(fileEnd) ? 'dart' : 'native';
  const files = readPackage.files(platform)[side];
  const i = files.findIndex((f) => f.endsWith(fileEnd));
  assert.ok(i >= 0, `no ${fileEnd}`);
  assert.ok(pkg[side][i].includes(from), `the plant's anchor is gone from ${fileEnd}: ${from}`);
  pkg[side][i] = pkg[side][i].replace(from, to);
  return seam(platform, pkg);
}

for (const [name, platform, file, from, to, want] of [
  ['an iOS container handler removed', 'ios', 'ios/ContainerManager.swift',
    'case "deleteContainer":', 'case "deleteContainerX":', { unanswered: 'deleteContainer' }],
  ['a Linux container handler removed', 'linux', 'linux/container_manager.cc',
    'string_equals(method, "hasContainer")', 'string_equals(method, "hasContainerX")', { unanswered: 'hasContainer' }],
  ['an Android enum handler removed', 'android', 'webview/WebViewChannelDelegate.java',
    'case zoomBy:', 'case zoomByX:', { unanswered: 'zoomBy' }],
  ['the Linux icon event no Dart takes', 'linux', 'in_app_webview/in_app_webview_controller.dart',
    'case "onReceivedIcon":', 'case "onReceivedIconX":', { untaken: 'onReceivedIcon' }],
]) {
  test(`caught: ${name}`, () => {
    const [[kind, method]] = Object.entries(want);
    assert.ok(planted(platform, file, from, to)[kind].includes(method));
  });
}

test('a reader that loses its idiom fails instead of passing', () => {
  const pkg = readPackage('linux');
  pkg.native = pkg.native.map((s) => s.replaceAll('string_equals(method', 'eq(method').replaceAll('strcmp(method', 'eq(method'));
  assert.throws(() => seam('linux', pkg), /no nativeHandled/);
});
