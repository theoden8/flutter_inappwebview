import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, gates, markers, readFiles, readFloor, readLedger, tag } from './patch_ledger.mjs';

const files = readFiles();
const state = () => ({ sites: markers(files), rows: readLedger(), known: gates(), floor: readFloor() });

test('every fork patch is in the ledger, and the held count is the floor', () => {
  const r = check(state());
  assert.deepEqual(r.problems, []);
  assert.ok(r.held + r.owed > 90, `${r.held + r.owed} sites: the reader lost markers`);
});

test('a new patch with no row is caught', () => {
  const s = state();
  const planted = new Map(files);
  const f = [...planted.keys()].find((k) => k.endsWith('CompatSettings.java'));
  planted.set(f, `${planted.get(f)}\n// ${tag} A second funnel.\n`);
  assert.deepEqual(check({ ...s, sites: markers(planted) }).problems,
    [`not in the ledger: ${f}\tA second funnel.`]);
});

test('a row whose patch is gone is caught', () => {
  const s = state();
  const planted = new Map(files);
  const f = [...planted.keys()].find((k) => k.endsWith('CompatSettings.java'));
  planted.set(f, planted.get(f).replace(tag, ''));
  const { problems } = check({ ...s, sites: markers(planted) });
  assert.ok(problems.some((p) => p.startsWith(`listed, no such marker: ${f}\t`)), problems.join('\n'));
  assert.ok(problems.some((p) => p.includes(`held ${s.floor - 1}, below the floor ${s.floor}`)), problems.join('\n'));
});

test('a held site moved to owed falls below the floor', () => {
  const s = state();
  const rows = s.rows.map((r) => (r.heldBy.includes('compat_settings') ? { ...r, heldBy: [] } : r));
  assert.deepEqual(check({ ...s, rows }).problems, [`held ${s.floor - 1}, below the floor ${s.floor} in levels.tsv`]);
});

test('a row naming a gate that does not exist is caught', () => {
  const s = state();
  const rows = s.rows.map((r) => (r.heldBy.includes('compat_settings') ? { ...r, heldBy: ['compat_setings'] } : r));
  assert.ok(check({ ...s, rows }).problems.some((p) => p.startsWith('no gate compat_setings in verify/')));
});

test('a repeated text in one file is keyed by its order', () => {
  const sites = markers(new Map([['a.dart', `// ${tag} same\n// ${tag} same\n`]]));
  assert.deepEqual(sites, ['a.dart\tsame', 'a.dart\tsame #2']);
});
