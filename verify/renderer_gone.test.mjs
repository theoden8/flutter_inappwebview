// Every WebViewClient the Android plugin defines answers onRenderProcessGone.
//
// Rung 5 (a test over source text): Java cannot require an override of a
// method that has a default. The default returns false, and a WebView whose
// client returns false when its renderer goes away makes Chromium kill the
// whole app (upstream #2945: dispose()'s own client lacked it).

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

function bodyFrom(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error('unbalanced');
}

// Each client body: a class extending a WebViewClient, or an anonymous one.
export function clients(files) {
  const found = [];
  for (const [name, raw] of files) {
    const src = stripComments(raw);
    const pattern = /(?:class\s+(\w+)\s+extends\s+(?:WebViewClient|WebViewClientCompat)\b[^{]*|new\s+(?:WebViewClient|WebViewClientCompat)\s*\(\s*\)\s*)\{/g;
    for (const m of src.matchAll(pattern)) {
      const at = src.indexOf('{', m.index + m[0].length - 1);
      const line = src.slice(0, m.index).split('\n').length;
      found.push({ where: `${name}:${line}`, body: bodyFrom(src, at) });
    }
  }
  return found;
}

const unanswered = (files) =>
  clients(files)
    .filter((c) => !/\bboolean\s+onRenderProcessGone\s*\(/.test(c.body))
    .map((c) => c.where);

const tree = () =>
  javaFiles(javaDir).map((f) => [f.slice(javaDir.length + 1), readFileSync(f, 'utf8')]);

test('every WebViewClient answers onRenderProcessGone', () => {
  const files = tree();
  assert.ok(clients(files).length >= 3, 'the reader no longer finds the clients');
  assert.deepEqual(unanswered(files), []);
});

test('caught: dispose() swapping in a client without it (#2945)', () => {
  const files = tree().map(([name, src]) => [
    name,
    name.endsWith('InAppWebView.java')
      ? src.replace(/public boolean onRenderProcessGone\(WebView view, RenderProcessGoneDetail detail\) \{\n\s*\/\/[^\n]*\n(\s*\/\/[^\n]*\n)*\s*destroy\(\);\n\s*return true;\n\s*\}/, '')
      : src,
  ]);
  assert.deepEqual(unanswered(files).map((w) => w.split(':')[0]), [
    'com/pichillilorenzo/flutter_inappwebview_android/webview/in_app_webview/InAppWebView.java',
  ]);
});
