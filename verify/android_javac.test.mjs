import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { root } from './settings_seam.mjs';

const plugin = join(root, 'flutter_inappwebview_android/android');
const javaRoot = 'src/main/java/com/pichillilorenzo/flutter_inappwebview_android';

function run(dir) {
  const r = spawnSync(join(root, 'verify/android_javac.sh'), {
    env: { ...process.env, ANDROID_PLUGIN_DIR: dir },
    encoding: 'utf8',
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

// A copy of the plugin with one edit, for a mistake javac must refuse.
function planted(file, from, to) {
  const dir = mkdtempSync(join(tmpdir(), 'android-javac-'));
  cpSync(join(plugin, 'build.gradle'), join(dir, 'build.gradle'));
  cpSync(join(plugin, 'src'), join(dir, 'src'), { recursive: true });
  const path = join(dir, javaRoot, file);
  const src = readFileSync(path, 'utf8');
  assert.ok(src.includes(from), `the plant's anchor is gone from ${file}: ${from}`);
  writeFileSync(path, src.replace(from, to));
  return dir;
}

test('the Android plugin compiles', () => {
  const { status, out } = run(plugin);
  assert.equal(status, 0, out);
  assert.match(out, /android_javac: \d+ sources against platform-\d+/);
});

for (const [name, file, from, to, error] of [
  ['a call with the wrong type', 'webview/in_app_webview/InAppWebView.java',
    'loadUrl("about:blank");', 'loadUrl(42);', /no suitable method found for loadUrl\(int\)/],
  ['a resource that does not exist', 'in_app_browser/InAppBrowserSettings.java',
    'R.id.menu_search', 'R.id.menu_searchh', /cannot find symbol/],
]) {
  test(`caught: ${name}`, () => {
    const dir = planted(file, from, to);
    try {
      const { status, out } = run(dir);
      assert.notEqual(status, 0, out);
      assert.match(out, error);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
