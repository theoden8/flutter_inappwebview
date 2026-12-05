// The calls WebSpace's model awaits, as its printer writes them
// (platform_contract.tsv, regenerated at the commit webspace.pin names), held
// to this fork per channel and platform: the Dart file that opens the channel
// invokes each method, and a native handler of that channel answers it. A
// channel's handlers are the unit that declares its name, when it dispatches,
// and each *ChannelDelegate that unit names. The on_error column says what the
// app makes of a native error exit: absorbed by its wrapper, reported as a
// value a step reads, or refused with the failure a step's Refused arm takes,
// each held there by fork_errors_test.dart; a row naming none is refused here,
// so no native error exit of a contract method lands where the model has no
// path.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { root, stripComments } from './settings_seam.mjs';
import { readPackage, readers } from './method_channels.mjs';

export const header = '# platform_call\tchannel\tmethods\ton_error\tplatforms';
const onErrors = /^(absorbed|reported|refused:\w+(,\w+)*)$/;
const platforms = ['android', 'ios', 'macos', 'linux'];
const lang = { android: 'java', ios: 'swift', macos: 'swift', linux: 'linux' };

export function readContract(text) {
  const [first, ...lines] = text.split('\n').filter(Boolean);
  if (first !== header) throw new Error(`platform_contract.tsv: header is not ${header}`);
  return lines.map((line, i) => {
    const [call, channel, methods, onError, on, ...rest] = line.split('\t');
    if (on === undefined || rest.length) throw new Error(`platform_contract.tsv:${i + 2}: want five columns`);
    if (!onErrors.test(onError)) throw new Error(`platform_contract.tsv:${i + 2}: no path for a native error: '${onError}'`);
    const unknown = on.split(',').filter((p) => !platforms.includes(p));
    if (unknown.length) throw new Error(`platform_contract.tsv:${i + 2}: no platform ${unknown}`);
    return { call, channel, methods: methods.split(','), onError, on: on.split(',') };
  });
}

// A platform package's sources by file, comments blanked.
export function readSources(platform, dir = root) {
  const files = readPackage.files(platform, dir);
  const read = (f) => ({ file: f, src: stripComments(readFileSync(f, 'utf8')) });
  return { dart: files.dart.map(read), native: files.native.map(read) };
}

// The literal a source names the channel by: the whole name, or for a
// per-view channel (`..._*`) its prefix, which Dart follows with `$id`.
const literal = (channel, quote, dart) => (channel.endsWith('*')
  ? `${quote}${channel.slice(0, -1)}${dart ? '$' : quote}`
  : `${quote}${channel}${quote}`);

// Native units: a Linux .h and .cc are one, keyed by path without extension.
function units(native) {
  const byKey = new Map();
  for (const { file, src } of native) {
    const key = file.replace(/\.\w+$/, '');
    byKey.set(key, `${byKey.get(key) ?? ''}\n${src}`);
  }
  return [...byKey].map(([key, src]) => ({
    key,
    src,
    types: key.includes('/linux/')
      ? [...src.matchAll(/\bclass\s+(\w+)[^;{]*\{/g)].map((m) => m[1])
      : [basename(key)],
  }));
}

export function check(rows, sources) {
  const problems = [];
  for (const { call, channel, methods, on } of rows) {
    for (const p of on) {
      const { dart, native } = sources[p];
      const l = lang[p];
      const all = units(native);
      const declaring = all.filter((u) => u.src.includes(literal(channel, '"', false)));
      if (!declaring.length) {
        problems.push(`${call}\t${p}\tno native unit names ${channel}`);
        continue;
      }
      const handlers = all.filter((u) => readers[`${l}Handled`](u.src).size
        && (declaring.includes(u)
          || u.types.some((t) => t.endsWith('ChannelDelegate') && declaring.some((d) => new RegExp(`\\b${t}\\b`).test(d.src)))));
      const raw = new Map(native.flatMap(({ src }) => [...src.matchAll(/\bcase\s+(\w+)\s*=\s*"(\w+)"/g)].map((m) => [m[1], m[2]])));
      const answered = new Set(handlers.flatMap((u) => [...readers[`${l}Handled`](u.src)].map((c) => raw.get(c) ?? c)));
      const opening = dart.filter(({ src }) => src.includes(literal(channel, "'", true)));
      const invoked = new Set(opening.flatMap(({ src }) => [...readers.dartInvoked(src)]));
      if (!handlers.length) problems.push(`${call}\t${p}\tno handler dispatches for ${channel}`);
      if (!opening.length) problems.push(`${call}\t${p}\tno Dart file opens ${channel}`);
      for (const m of methods) {
        if (handlers.length && !answered.has(m)) problems.push(`${call}\t${p}\t${m} not answered on ${channel}`);
        if (opening.length && !invoked.has(m)) problems.push(`${call}\t${p}\t${m} not invoked where ${channel} is opened`);
      }
    }
  }
  return problems;
}

export const allSources = (dir = root) => Object.fromEntries(platforms.map((p) => [p, readSources(p, dir)]));

if (process.argv[1]?.endsWith('platform_contract.mjs')) {
  const problems = check(readContract(readFileSync(process.argv[2], 'utf8')), allSources());
  for (const p of problems) console.error(p);
  process.exitCode = problems.length ? 1 : 0;
}
