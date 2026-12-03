// The settings seam: every key InAppWebViewSettings.toMap() sends to a native
// platform its declaration says it supports, that platform's parser reads.
//
// Rung 5 (a test over source text): Dart, Java, Swift and C++ meet only
// through a map of strings, and no compiler sees both ends. BUG-014 caution 7
// in webspace_app is the class: the Dart side logs what it sent, the native
// side acts on what it parsed, and nothing compared them.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// The platforms the fork ships and the parser each reads keys with.
export const platforms = {
  android: {
    annotation: 'AndroidPlatform',
    file: 'flutter_inappwebview_android/android/src/main/java/com/pichillilorenzo/flutter_inappwebview_android/webview/in_app_webview/InAppWebViewSettings.java',
    keys: (src) => javaKeys(src),
  },
  ios: {
    annotation: 'IOSPlatform',
    file: 'flutter_inappwebview_ios/ios/flutter_inappwebview_ios/Sources/flutter_inappwebview_ios/InAppWebView/InAppWebViewSettings.swift',
    keys: (src) => swiftKeys(src),
  },
  macos: {
    annotation: 'MacOSPlatform',
    file: 'flutter_inappwebview_macos/macos/flutter_inappwebview_macos/Sources/flutter_inappwebview_macos/InAppWebView/InAppWebViewSettings.swift',
    keys: (src) => swiftKeys(src),
  },
  linux: {
    annotation: 'LinuxPlatform',
    file: 'flutter_inappwebview_linux/linux/in_app_webview/in_app_webview_settings.cc',
    keys: (src) => linuxKeys(src),
  },
};

const declarationFile =
  'flutter_inappwebview_platform_interface/lib/src/in_app_webview/in_app_webview_settings.dart';
const generatedFile =
  'flutter_inappwebview_platform_interface/lib/src/in_app_webview/in_app_webview_settings.g.dart';

// The text from `open` (an opening bracket's index) to its matching close.
function balanced(src, open) {
  const pairs = { '(': ')', '{': '}', '[': ']' };
  const close = pairs[src[open]];
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === src[open]) depth++;
    else if (src[i] === close && --depth === 0) return src.slice(open + 1, i);
  }
  throw new Error(`unbalanced ${src[open]} at ${open}`);
}

// The body of the declaration that starts with `marker`: past its parameter
// list, if it has one, to the brace that opens it.
export function bodyAfter(src, marker) {
  let at = src.indexOf(marker);
  if (at < 0) throw new Error(`not found: ${marker}`);
  at += marker.length;
  if (marker.endsWith('(')) at += balanced(src, at - 1).length + 1;
  return balanced(src, src.indexOf('{', at));
}

// The source with its comments blanked, strings kept: a regex alone reads the
// `/*` of "image/*" as a comment that runs to the next `*/`.
export function stripComments(src) {
  let out = '';
  for (let i = 0; i < src.length; ) {
    const two = src.slice(i, i + 2);
    if (two === '//') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (two === '/*') {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) throw new Error(`unterminated comment at ${i}`);
      out += src.slice(i, end + 2).replace(/[^\n]/g, ' ');
      i = end + 2;
    } else if (src[i] === '"' || src[i] === "'") {
      const quote = src[i];
      let j = i + 1;
      while (j < src.length && src[j] !== quote && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else {
      out += src[i++];
    }
  }
  return out;
}

// Each field of InAppWebViewSettings_ the generated toMap() sends, with the
// platforms its @SupportedPlatforms names.
export function dartFields({ declaration, generated }) {
  const sent = new Set(
    [...bodyAfter(generated, 'Map<String, dynamic> toMap(').matchAll(/"(\w+)":/g)].map((m) => m[1]),
  );
  const body = bodyAfter(stripComments(declaration), 'class InAppWebViewSettings_');
  const fields = new Map();
  let annotations = '';
  for (const line of body.split('\n')) {
    const field = line.match(/^ {2}(?!return\b)[\w<>?,\s]+?\s(\w+);\s*$/);
    if (field) {
      const names = [...annotations.matchAll(/\b(\w+Platform)\(/g)].map((m) => m[1]);
      if (sent.has(field[1])) fields.set(field[1], new Set(names));
      annotations = '';
    } else {
      annotations += line + '\n';
    }
  }
  if (sent.size === 0) throw new Error('toMap() sends no keys: the reader no longer finds them');
  for (const key of sent) {
    if (!fields.has(key)) throw new Error(`toMap() sends ${key}, which the declaration does not declare`);
  }
  return fields;
}

// Android: the cases of parse()'s switch.
export function javaKeys(src) {
  const body = bodyAfter(stripComments(src), 'public InAppWebViewSettings parse(');
  return new Set([...body.matchAll(/case\s+"(\w+)"\s*:/g)].map((m) => m[1]));
}

// Linux: the keys the constructor from a map looks up.
export function linuxKeys(src) {
  const body = bodyAfter(stripComments(src), 'InAppWebViewSettings::InAppWebViewSettings(FlValue* map)');
  return new Set([...body.matchAll(/\(\s*map\s*,\s*"(\w+)"/g)].map((m) => m[1]));
}

// A Swift type ISettings.parse cannot set: it asks responds(to:), which only
// sees what Objective-C can represent. An optional value type (Int?, Bool?,
// UIEdgeInsets?) and a collection of Any? are invisible to it, so the key is
// skipped with no error.
export function objcInvisible(type) {
  const t = type.replace(/\s+/g, '');
  if (/Any\?/.test(t)) return true;
  const optional = t.match(/^(\w+)\?$/);
  return optional != null && optional[1] !== 'String' && !/^NS|^UI(Color|Image)$/.test(optional[1]);
}

// iOS and macOS: keys parse() reads by name, and the properties the
// reflective ISettings.parse can set.
export function swiftKeys(src) {
  const cls = bodyAfter(stripComments(src), 'class InAppWebViewSettings');
  const parse = bodyAfter(cls, 'override func parse(');
  const keys = new Set([...parse.matchAll(/settings\["(\w+)"\]/g)].map((m) => m[1]));
  const outside = cls.replace(parse, '');
  for (const m of outside.matchAll(/^\s*(?:@objc\s+)?(?:public\s+)?var\s+(\w+)\s*(?::\s*([^=\n]+?))?\s*(?:=.*)?$/gm)) {
    const [, name, type] = m;
    if (type != null && objcInvisible(type)) continue;
    keys.add(name.replace(/^_/, ''));
  }
  return keys;
}

// The keys a platform is declared to support and its parser does not read.
export function dropped({ fields, platform, nativeKeys }) {
  const missing = [];
  for (const [key, names] of fields) {
    if (names.has(platforms[platform].annotation) && !nativeKeys.has(key)) missing.push(key);
  }
  return missing.sort();
}

export function readTree(dir = root) {
  const read = (f) => readFileSync(join(dir, f), 'utf8');
  return {
    declaration: read(declarationFile),
    generated: read(generatedFile),
    native: Object.fromEntries(Object.entries(platforms).map(([p, { file }]) => [p, read(file)])),
  };
}

export function seam(tree) {
  const fields = dartFields(tree);
  return Object.fromEntries(
    Object.keys(platforms).map((platform) => {
      const nativeKeys = platforms[platform].keys(tree.native[platform]);
      if (nativeKeys.size === 0) throw new Error(`${platform}: the reader finds no keys in its parser`);
      return [platform, dropped({ fields, platform, nativeKeys })];
    }),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [platform, keys] of Object.entries(seam(readTree()))) {
    for (const key of keys) console.log(`${platform}\t${key}`);
  }
}
