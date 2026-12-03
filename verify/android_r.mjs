// Writes the R class a library build would generate: the plugin's own
// resources and the symbols of every dependency (their R.txt), so javac sees
// a reference to a resource that exists and fails on one that does not.
// Usage: node android_r.mjs <res dir> <dir of R.txt files> <package> <out dir>
// Each <name>.txt beside a <name>.pkg (the package its AAR manifest names)
// also gets that package's own R, as `androidx.appcompat.R` is referred to.

import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const [res, symbols, pkg, out] = process.argv.slice(2);
const fields = new Map();
const add = (type, name, array = false, into = fields) => {
  if (!into.has(type)) into.set(type, new Map());
  into.get(type).set(name.replace(/[.:-]/g, '_'), array);
};

function write(pkgName, table) {
  const body = [...table]
    .map(([type, names]) =>
      `  public static final class ${type} {\n` +
      [...names].map(([n, array]) => `    public static ${array ? 'int[]' : 'int'} ${n} = ${array ? '{}' : '0'};\n`).join('') +
      '  }\n')
    .join('');
  const dir = join(out, ...pkgName.split('.'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'R.java'), `package ${pkgName};\n\npublic final class R {\n${body}}\n`);
}

const written = new Set([pkg]);
for (const file of existsSync(symbols) ? readdirSync(symbols).filter((f) => f.endsWith('.txt')) : []) {
  const own = new Map();
  for (const line of readFileSync(join(symbols, file), 'utf8').split('\n')) {
    const m = line.match(/^(int|int\[\]) (\w+) (\w+)/);
    if (m) {
      add(m[2], m[3], m[1] === 'int[]');
      add(m[2], m[3], m[1] === 'int[]', own);
    }
  }
  const pkgFile = join(symbols, file.replace(/\.txt$/, '.pkg'));
  const depPkg = existsSync(pkgFile) ? readFileSync(pkgFile, 'utf8').trim() : '';
  if (depPkg && own.size > 0 && !written.has(depPkg)) {
    written.add(depPkg);
    write(depPkg, own);
  }
}

const values = { string: 'string', color: 'color', dimen: 'dimen', style: 'style', bool: 'bool', integer: 'integer' };
for (const dir of readdirSync(res)) {
  const type = dir.split('-')[0];
  for (const file of readdirSync(join(res, dir))) {
    const text = readFileSync(join(res, dir, file), 'utf8');
    for (const m of text.matchAll(/@\+id\/(\w+)/g)) add('id', m[1]);
    if (type === 'values') {
      for (const m of text.matchAll(/<(\w+)\s[^>]*name="([^"]+)"/g)) {
        if (values[m[1]]) add(values[m[1]], m[2]);
      }
    } else {
      add(type, file.replace(/\..*$/, ''));
    }
  }
}

write(pkg, fields);
