import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { root } from './settings_seam.mjs';

const cache = process.env.FORK_VERIFY_CACHE ?? join(homedir(), '.cache/fork-verify');
const iface = 'flutter_inappwebview_platform_interface';

function run(script, args) {
  const r = spawnSync(join(root, 'verify', script), args, { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
}

// This checkout's Dart packages, committed as a repository of their own (the
// gates copy what git lists), with one edit. Kept at a fixed path so the
// build and pub caches stay warm between runs.
function planted(name, file, from, to) {
  const dir = join(cache, 'plant', name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const sh = (cmd, cwd) => {
    const r = spawnSync('bash', ['-c', cmd], { cwd, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  sh(`git ls-files -co --exclude-standard -z | grep -zE '^(dev_packages|flutter_inappwebview[a-z_]*)/' `
    + `| grep -zv '/example/' | tar --null -T - -cf - | tar -xf - -C '${dir}'`, root);
  const path = join(dir, file);
  const src = readFileSync(path, 'utf8');
  assert.ok(src.includes(from), `the plant's anchor is gone from ${file}: ${from}`);
  writeFileSync(path, src.replace(from, to));
  sh('git init -q && git add -A', dir);
  return dir;
}

test('every generated file is what its declaration builds', () => {
  const { status, out } = run('codegen.sh', []);
  assert.equal(status, 0, out);
  assert.match(out, /codegen: ok \(\d+ generated files match\)/);
});

test('a hand edit to a generated file is caught', () => {
  const dir = planted('codegen', `${iface}/lib/src/platform_container_controller.g.dart`,
    '  releaseWebExtensions,\n', '  releaseWebExtensions,\n\n  webExtensionProblems,\n');
  const { status, out } = run('codegen.sh', [dir]);
  assert.notEqual(status, 0, out);
  assert.match(out, /differs from its build: .*platform_container_controller\.g\.dart/);
});

test('every package analyzes against its siblings', () => {
  const { status, out } = run('dart_analyze.sh', []);
  assert.equal(status, 0, out);
  assert.match(out, /dart_analyze: ok \(8 packages/);
});

test('an interface change the platforms do not follow is caught', () => {
  const dir = planted('analyze', `${iface}/lib/src/platform_container_controller.dart`,
    'Future<void> removeWebExtensionData(', 'Future<void> removeWebExtensionDataOf(');
  const { status, out } = run('dart_analyze.sh', [dir, iface, 'flutter_inappwebview_ios']);
  assert.notEqual(status, 0, out);
  assert.match(out, /flutter_inappwebview_ios\/lib\/src\/.*\tOVERRIDE_ON_NON_OVERRIDING_MEMBER/);
});
