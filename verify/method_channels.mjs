// The method channel seam, read from source per platform package: a method
// the Dart side invokes that no native handler answers, and an event native
// code invokes that no Dart handler takes. Names are matched across the whole
// package, not per channel, so it misses a method answered on a different
// channel than the one that calls it; what it reports is never answered at all.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { root, stripComments } from './settings_seam.mjs';

export const packages = {
  android: { dart: 'flutter_inappwebview_android/lib', native: 'flutter_inappwebview_android/android/src/main', ext: /\.java$/ },
  ios: { dart: 'flutter_inappwebview_ios/lib', native: 'flutter_inappwebview_ios/ios', ext: /\.swift$/ },
  macos: { dart: 'flutter_inappwebview_macos/lib', native: 'flutter_inappwebview_macos/macos', ext: /\.swift$/ },
  linux: { dart: 'flutter_inappwebview_linux/lib', native: 'flutter_inappwebview_linux/linux', ext: /\.(cc|h)$/ },
};

function walk(dir, ext, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (ext.test(name)) out.push(p);
  }
  return out;
}

const names = (src, re) => new Set([...src.matchAll(re)].map((m) => m[1]));
const union = (sets) => new Set(sets.flatMap((s) => [...s]));

// A file that dispatches on a method name: Java's onMethodCall, Swift's
// handle(_ call:), Dart's method call handler. Other switches on strings
// (a settings parser) are not handlers.
const dispatches = {
  java: /\bonMethodCall\s*\(/,
  swift: /\bfunc\s+handle\s*\(\s*_\s+call\s*:/,
  dart: /\b(?:handleMethod|setMethodCallHandler|_handleMethod)\b|\bcall\.method\b/,
};

export const readers = {
  dartInvoked: (src) => names(src, /\binvokeMethod(?:<[^()]*?>)?\(\s*['"](\w+)['"]/g),
  dartHandled: (src) => (dispatches.dart.test(src)
    ? names(src, /(?:\bcase\s+|\bcall\.method\s*==\s*)['"](\w+)['"]/g)
    : new Set()),
  javaHandled: (src) => (dispatches.java.test(src) ? caseLabels(src) : new Set()),
  javaInvoked: (src) => names(src, /\binvokeMethod\(\s*"(\w+)"/g),
  swiftHandled: (src) => (dispatches.swift.test(src) ? caseLabels(src) : new Set()),
  swiftInvoked: (src) => names(src, /\binvokeMethod\(\s*"(\w+)"/g),
  linuxHandled: (src) => names(src, /\b(?:strcmp|string_equals|g_strcmp0)\(\s*method\w*\s*,\s*"(\w+)"/g),
  linuxInvoked: (src) => names(src, /\binvokeMethod\(\s*"(\w+)"/g),
};

// Every label of a `case` in a dispatching file, quoted or an enum value
// (`case loadUrl:`, `case .loadUrl, .reload:`), as written.
function caseLabels(src) {
  const out = new Set();
  for (const m of src.matchAll(/\bcase\s+([^:;{}]+?)\s*:/g)) {
    for (const part of m[1].split(',')) {
      const label = part.trim().match(/^(?:"(\w+)"|\.?(\w+))$/);
      if (label) out.add(label[1] ?? label[2]);
    }
  }
  return out;
}

// Swift's method enums: `case loadUrl = "loadUrl"` answers the raw value.
const rawValues = (src) => new Map([...src.matchAll(/\bcase\s+(\w+)\s*=\s*"(\w+)"/g)].map((m) => [m[1], m[2]]));

const lang = { android: 'java', ios: 'swift', macos: 'swift', linux: 'linux' };

// The sources of one platform package, comments blanked, in the order
// readPackage.files lists them.
export function readPackage(platform, dir = root) {
  const files = readPackage.files(platform, dir);
  const read = (f) => stripComments(readFileSync(f, 'utf8'));
  return { dart: files.dart.map(read), native: files.native.map(read) };
}
readPackage.files = (platform, dir = root) => {
  const { dart, native, ext } = packages[platform];
  return {
    dart: walk(join(dir, dart), /\.dart$/).filter((f) => !f.endsWith('.g.dart')),
    native: walk(join(dir, native), ext),
  };
};

export function seam(platform, { dart, native }) {
  const l = lang[platform];
  const dartInvoked = union(dart.map(readers.dartInvoked));
  const dartHandled = union(dart.map(readers.dartHandled));
  const raw = new Map(native.flatMap((src) => [...rawValues(src)]));
  const nativeHandled = new Set([...union(native.map(readers[`${l}Handled`]))].map((c) => raw.get(c) ?? c));
  const nativeInvoked = union(native.map(readers[`${l}Invoked`]));
  for (const [what, set] of Object.entries({ dartInvoked, dartHandled, nativeHandled, nativeInvoked })) {
    if (set.size === 0) throw new Error(`${platform}: no ${what}: the reader lost its idiom`);
  }
  return {
    unanswered: [...dartInvoked].filter((m) => !nativeHandled.has(m)).sort(),
    untaken: [...nativeInvoked].filter((m) => !dartHandled.has(m)).sort(),
  };
}

export const all = (dir = root) =>
  Object.keys(packages).flatMap((p) => {
    const { unanswered, untaken } = seam(p, readPackage(p, dir));
    return [...unanswered.map((m) => `${p}\tdart->native\t${m}`), ...untaken.map((m) => `${p}\tnative->dart\t${m}`)];
  });

if (process.argv[1]?.endsWith('method_channels.mjs')) for (const line of all()) console.log(line);
