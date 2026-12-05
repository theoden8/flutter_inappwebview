import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './settings_seam.mjs';
import { allSources, check, header, readContract } from './platform_contract.mjs';

const debt = readFileSync(join(root, 'verify/platform_contract_debt.tsv'), 'utf8')
  .split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t').slice(0, 3));
const owed = (problem) => debt.some(([call, platform, method]) =>
  problem.startsWith(`${call}\t${platform}\t${method} `));

function pinned() {
  const r = spawnSync(join(root, 'verify/platform_contract.sh'), { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return readFileSync(r.stdout.trim(), 'utf8');
}

test('every call WebSpace awaits is answered on its channel, but the listed debt', () => {
  const rows = readContract(pinned());
  assert.ok(rows.length > 0, 'the pinned contract has no rows');
  const problems = check(rows, allSources());
  assert.deepEqual(problems.filter((p) => !owed(p)), []);
  for (const d of debt) {
    assert.ok(problems.some((p) => p.startsWith(`${d.join('\t')} `)), `paid, drop it from the debt: ${d.join('\t')}`);
  }
});

// A contract of the rows a plant reaches, so a plant does not need the pin.
const contract = (...rows) => readContract([header, ...rows].join('\n'));
const cookies = 'com.pichillilorenzo/flutter_inappwebview_cookiemanager';
const webView = 'com.pichillilorenzo/flutter_inappwebview_*';
const headlessView = 'com.pichillilorenzo/flutter_headless_inappwebview_*';

function planted(platform, fileEnd, from, to) {
  const sources = allSources();
  const side = /\.dart$/.test(fileEnd) ? 'dart' : 'native';
  const entry = sources[platform][side].find(({ file }) => file.endsWith(fileEnd));
  assert.ok(entry, `no ${fileEnd}`);
  assert.ok(entry.src.includes(from), `the plant's anchor is gone from ${fileEnd}: ${from}`);
  entry.src = entry.src.replaceAll(from, to);
  return sources;
}

test('the planted rows hold before their plants', () => {
  assert.deepEqual(check(contract(
    `cookieSet\t${cookies}\tsetCookie\trefused:CookieJarFailure\tandroid,ios,macos,linux`,
    `webViewSaveState\t${webView}\tsaveState\tabsorbed\tandroid,ios,macos,linux`,
    `headlessClose\t${headlessView}\tdispose\trefused:HeadlessCloseFailure\tandroid,ios,macos,linux`,
  ), allSources()), []);
});

test('caught: a method answered only on another channel', () => {
  const sources = planted('android', '/MyCookieManager.java', 'case "setCookie":', 'case "setCookieX":');
  const proxy = sources.android.native.find(({ file }) => file.endsWith('/ProxyManager.java'));
  proxy.src = proxy.src.replace('case "setProxyOverride":', 'case "setCookie":\n      case "setProxyOverride":');
  assert.deepEqual(check(contract(`cookieSet\t${cookies}\tsetCookie\tabsorbed\tandroid`), sources),
    [`cookieSet\tandroid\tsetCookie not answered on ${cookies}`]);
});

test('caught: a channel whose delegate the declaring class no longer names', () => {
  const sources = planted('ios', '/InAppWebView/InAppWebView.swift', 'WebViewChannelDelegate', 'ViewDelegate');
  assert.deepEqual(check(contract(`webViewSaveState\t${webView}\tsaveState\tabsorbed\tios`), sources),
    [`webViewSaveState\tios\tno handler dispatches for ${webView}`]);
});

test('caught: a method the Dart side stops sending', () => {
  const sources = planted('linux', 'in_app_webview/headless_in_app_webview.dart',
    "invokeMethod('dispose'", "invokeMethod('disposeX'");
  assert.deepEqual(check(contract(`headlessClose\t${headlessView}\tdispose\tabsorbed\tlinux`), sources),
    [`headlessClose\tlinux\tdispose not invoked where ${headlessView} is opened`]);
});

test('caught: a channel no platform names', () => {
  const renamed = 'com.pichillilorenzo/flutter_inappwebview_cookiejar';
  assert.deepEqual(check(contract(`cookieSet\t${renamed}\tsetCookie\tabsorbed\tmacos`), allSources()),
    [`cookieSet\tmacos\tno native unit names ${renamed}`]);
});

test('a contract the printer did not write is refused', () => {
  assert.throws(() => readContract('# call\tchannel\n'), /header/);
  assert.throws(() => contract(`cookieSet\t${cookies}\tsetCookie\tabsorbed\twindows`), /no platform windows/);
  assert.throws(() => contract(`cookieSet\t${cookies}\tsetCookie\t\tmacos`), /no path for a native error/);
  assert.throws(() => contract(`cookieSet\t${cookies}\tsetCookie\trefused:\tmacos`), /no path for a native error/);
});
