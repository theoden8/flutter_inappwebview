// The Linux move of a container out of the folder every app once shared
// (flutter_inappwebview_linux/linux/legacy_containers.cc), compiled with the
// C++ driver beside this file and run over real folders, one of them on a
// second file system. Each planted mistake is the source with one fact moved,
// and must fail the driver.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from './settings_seam.mjs';

const source = join(root, 'flutter_inappwebview_linux/linux/legacy_containers.cc');
const header = join(root, 'flutter_inappwebview_linux/linux');
const driver = join(root, 'verify/legacy_containers_test.cc');
const cache = join(homedir(), '.cache/fork-verify');

function twoFileSystems() {
  mkdirSync(cache, { recursive: true });
  const places = [cache, tmpdir(), '/dev/shm'];
  for (const a of places) {
    for (const b of places) {
      try {
        if (statSync(a).dev !== statSync(b).dev) return [a, b];
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
  }
  throw new Error(`legacy_containers: no two of ${places.join(', ')} are on different file systems`);
}

const [near, far] = twoFileSystems();
const work = mkdtempSync(join(cache, 'legacy-containers-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

function run(cc, name) {
  const bin = join(work, name);
  execFileSync('g++', ['-std=c++17', '-Wall', '-Werror', '-I', header, cc, driver, '-o', bin]);
  const scratch = mkdtempSync(join(near, `${name}-`));
  const away = mkdtempSync(join(far, `${name}-`));
  try {
    return spawnSync(bin, [scratch, away], { encoding: 'utf8' });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(away, { recursive: true, force: true });
  }
}

test('legacy containers move into the app folder', () => {
  const r = run(source, 'real');
  assert.equal(r.status, 0, r.stderr + r.stdout);
});

const planted = {
  'overwrites the app copy': (s) => s.replace(
    'if (fs::exists(fs::symlink_status(to, ec))) return LegacyMove::kept_both;', ''),
  'takes an id above the folder': (s) => s.replace('id != ".." &&', ''),
  'takes an id with a separator': (s) => s.replace("id.find('/') == std::string::npos &&", ''),
  'removes the shared folder with what is left in it': (s) => s.replace(
    'fs::remove(legacy_root, not_empty);', 'fs::remove_all(legacy_root, not_empty);'),
  'gives up across file systems': (s) => s.replace(
    'if (ec == std::errc::cross_device_link) {', 'if (false) {'),
  'leaves the old copy after a copy': (s) => s.replace(
    'fs::remove_all(from, ec);\n    if (ec) {', 'if (ec) {'),
  'moves a plain file': (s) => s.replace(
    'if (!fs::is_directory(fs::symlink_status(from, ec))) return LegacyMove::none;',
    'if (!fs::exists(fs::symlink_status(from, ec))) return LegacyMove::none;'),
};

for (const [name, plant] of Object.entries(planted)) {
  test(`caught: ${name}`, () => {
    const real = readFileSync(source, 'utf8');
    const mutant = plant(real);
    assert.notEqual(mutant, real, 'the plant applies');
    const cc = join(work, `${name.replace(/\W+/g, '_')}.cc`);
    writeFileSync(cc, mutant);
    const r = run(cc, name.replace(/\W+/g, '_'));
    assert.notEqual(r.status, 0, `the driver passed with the mistake planted:\n${r.stdout}`);
  });
}
