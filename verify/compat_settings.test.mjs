// Every WebSettingsCompat call in the Android plugin goes through
// CompatSettings, which survives the vendor WebView that refuses the cast
// every such call makes (upstream #2397, #2893).
//
// Rung 5 (a test over source text): a static call cannot be made private to
// one class from Java, so nothing but this stops a bare call.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { root, stripComments } from './settings_seam.mjs';

const javaDir = join(root, 'flutter_inappwebview_android/android/src/main/java');

function javaFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? javaFiles(join(dir, e.name)) : e.name.endsWith('.java') ? [join(dir, e.name)] : [],
  );
}

const tree = () => javaFiles(javaDir).map((f) => [f.slice(javaDir.length + 1), readFileSync(f, 'utf8')]);

// Calls not inside a CompatSettings.run or .get lambda's statement.
export function bare(files) {
  const found = [];
  for (const [name, raw] of files) {
    const src = stripComments(raw);
    for (const m of src.matchAll(/WebSettingsCompat\.\w+\(/g)) {
      const guard = src.lastIndexOf('CompatSettings.', m.index);
      const between = guard < 0 ? ';' : src.slice(guard, m.index);
      if (!/^CompatSettings\.(run|get)\(\(\) -> (new ArrayList<>\()?$/.test(between)) {
        found.push(`${name}:${src.slice(0, m.index).split('\n').length}`);
      }
    }
  }
  return found;
}

test('no WebSettingsCompat call bypasses CompatSettings', () => {
  const files = tree();
  const calls = files.reduce((n, [, s]) => n + (stripComments(s).match(/WebSettingsCompat\.\w+\(/g) ?? []).length, 0);
  assert.ok(calls >= 30, `the reader finds only ${calls} calls`);
  assert.deepEqual(bare(files), []);
});

test('caught: a bare call (#2893)', () => {
  const files = tree().map(([name, src]) => [
    name,
    src.replace(
      'CompatSettings.run(() -> WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, customSettings.algorithmicDarkeningAllowed));',
      'WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, customSettings.algorithmicDarkeningAllowed);',
    ),
  ]);
  assert.equal(bare(files).length, 1);
  assert.match(bare(files)[0], /InAppWebView\.java:\d+$/);
});
