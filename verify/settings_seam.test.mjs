import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, readTree, seam, stripComments } from './settings_seam.mjs';

const debt = readFileSync(join(root, 'verify/settings_seam_debt.tsv'), 'utf8')
  .split('\n')
  .filter((line) => line.trim() !== '' && !line.startsWith('#'))
  .map((line) => line.split('\t').slice(0, 2).join('\t'))
  .sort();

const flat = (result) =>
  Object.entries(result)
    .flatMap(([platform, keys]) => keys.map((key) => `${platform}\t${key}`))
    .sort();

test('every key a platform is declared to support, its parser reads, or the debt list names', () => {
  assert.deepEqual(flat(seam(readTree())), debt);
});

// Each planted mistake is a shape the seam has shipped before; the gate counts
// only while it catches every one.
function plant(platform, from, to) {
  const tree = readTree();
  const src = platform === 'declaration' ? tree.declaration : tree.native[platform];
  assert.ok(src.includes(from), `the plant's anchor is gone from ${platform}: ${from}`);
  const planted = src.replace(from, to);
  if (platform === 'declaration') tree.declaration = planted;
  else tree.native[platform] = planted;
  return flat(seam(tree)).filter((line) => !debt.includes(line));
}

test('caught: an Android case removed from parse()', () => {
  assert.deepEqual(plant('android', 'case "containerId":', 'case "containerIdRemoved":'), [
    'android\tcontainerId',
  ]);
});

test('caught: a Swift property Objective-C cannot see (BUG-014 caution 7)', () => {
  assert.deepEqual(plant('ios', 'var incognito = false', 'var incognito: Bool? = nil'), [
    'ios\tincognito',
  ]);
});

test('caught: parse() stops reading a key the reflective parse cannot set', () => {
  assert.deepEqual(
    plant('macos', 'settings["proxySettings"] as? [String: Any?]', 'settings["proxy"] as? [String: Any?]'),
    ['macos\tproxySettings'],
  );
});

test('caught: a Linux lookup under a misspelled key', () => {
  assert.deepEqual(plant('linux', '(map, "containerId"', '(map, "containerID"'), ['linux\tcontainerId']);
});

test('caught: the declaration claims a platform whose parser lacks the key', () => {
  assert.deepEqual(
    plant(
      'declaration',
      'bool? thirdPartyCookiesEnabled;',
      '@SupportedPlatforms(platforms: [LinuxPlatform()])\n  bool? thirdPartyCookiesEnabled;',
    ),
    ['linux\tthirdPartyCookiesEnabled'],
  );
});

test('a reader that finds nothing fails instead of passing', () => {
  const tree = readTree();
  tree.native.linux = tree.native.linux.replace(/\(\s*map\s*,\s*"/g, '(other, "');
  assert.throws(() => seam(tree), /linux: the reader finds no keys/);
});

test('comments are blanked, strings kept', () => {
  assert.equal(
    stripComments('a = "image/*"; // x\nb /* y */ = 1;'),
    'a = "image/*"; \nb         = 1;',
  );
});
