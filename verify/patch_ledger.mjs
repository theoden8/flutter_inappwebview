// Every `[WebSpace fork patch]` in the fork's code, each listed in
// patch_ledger.tsv as held by the gates it names or owed with the reason. A gate
// is named only where breaking what the marker says fails it; a gate that only
// compiles the file does not hold the patch. Not read: CHANGELOG.md (prose)
// and *.g.dart (the codegen gate holds each to the declaration listed here).
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { root } from './settings_seam.mjs';

export const tag = '[WebSpace fork patch]';
export const ledgerFile = join(root, 'verify/patch_ledger.tsv');
export const levelsFile = join(root, 'verify/levels.tsv');

const skipped = (f) => f.startsWith('verify/') || f.endsWith('CHANGELOG.md') || f.endsWith('.g.dart');

export function readFiles(dir = root) {
  const listed = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: dir, encoding: 'utf8' });
  const files = new Map();
  for (const f of listed.split('\n')) {
    if (!f || skipped(f)) continue;
    let src;
    try { src = readFileSync(join(dir, f), 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    if (src.includes(tag)) files.set(f, src);
  }
  return files;
}

// A site is its file and the text after the tag on its line; a text a file
// repeats takes ` #2`, ` #3` in order, so a line moving keeps its key.
export function markers(files) {
  const sites = [];
  for (const [file, src] of files) {
    if (skipped(file)) continue;
    const seen = new Map();
    for (const line of src.split('\n')) {
      const at = line.indexOf(tag);
      if (at < 0) continue;
      const text = line.slice(at + tag.length).replace(/\*\/\s*$/, '').trim();
      const n = (seen.get(text) ?? 0) + 1;
      seen.set(text, n);
      sites.push(`${file}\t${n === 1 ? text : `${text} #${n}`}`);
    }
  }
  return sites.sort();
}

export const gates = () => new Set(
  readdirSync(join(root, 'verify'))
    .map((f) => f.match(/^(\w+)\.(?:sh|test\.mjs)$/)?.[1])
    .filter(Boolean),
);

export function readLedger(text = readFileSync(ledgerFile, 'utf8')) {
  const rows = [];
  for (const [i, line] of text.split('\n').entries()) {
    if (!line || line.startsWith('#')) continue;
    const [file, marker, heldBy, note, ...rest] = line.split('\t');
    if (!note || rest.length) throw new Error(`patch_ledger.tsv:${i + 1}: want file, marker, held by, note`);
    rows.push({ key: `${file}\t${marker}`, heldBy: heldBy === '-' ? [] : heldBy.split(','), note });
  }
  return rows;
}

export const readFloor = (text = readFileSync(levelsFile, 'utf8')) => {
  const m = text.match(/^patch_ledger_held\t(\d+)$/m);
  if (!m) throw new Error('levels.tsv: no patch_ledger_held row');
  return Number(m[1]);
};

// The ledger's failures, empty when it holds.
export function check({ sites, rows, known, floor }) {
  const problems = [];
  const listed = new Map();
  for (const row of rows) {
    if (listed.has(row.key)) problems.push(`listed twice: ${row.key}`);
    listed.set(row.key, row);
    for (const g of row.heldBy) if (!known.has(g)) problems.push(`no gate ${g} in verify/: ${row.key}`);
  }
  const present = new Set(sites);
  for (const s of sites) if (!listed.has(s)) problems.push(`not in the ledger: ${s}`);
  for (const k of listed.keys()) if (!present.has(k)) problems.push(`listed, no such marker: ${k}`);
  const held = rows.filter((r) => r.heldBy.length && present.has(r.key)).length;
  if (held < floor) problems.push(`held ${held}, below the floor ${floor} in levels.tsv`);
  if (held > floor) problems.push(`held ${held}: raise patch_ledger_held in levels.tsv to it`);
  return { problems, held, owed: sites.length - held };
}

if (process.argv[1]?.endsWith('patch_ledger.mjs')) {
  if (process.argv[2] === '--sites') {
    for (const s of markers(readFiles())) console.log(s);
  } else {
    const r = check({ sites: markers(readFiles()), rows: readLedger(), known: gates(), floor: readFloor() });
    for (const p of r.problems) console.error(p);
    console.log(`patch_ledger: ${r.held} held, ${r.owed} owed`);
    process.exitCode = r.problems.length ? 1 : 0;
  }
}
