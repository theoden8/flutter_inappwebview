// The JavaScript a Swift function returns as a """ literal, with each
// \(interpolation) replaced by the value given for it. An interpolation with
// no value given throws, so a script that grows one fails its test instead of
// running with the placeholder text.

import { readFileSync } from 'node:fs';

export function swiftScript(file, func, values) {
  const src = readFileSync(file, 'utf8');
  const at = src.indexOf(`func ${func}(`);
  if (at < 0) throw new Error(`${file}: no func ${func}`);
  const open = src.indexOf('"""\n', at);
  const close = src.indexOf('"""', open + 4);
  const literal = src.slice(open + 4, close);
  let out = '';
  for (let i = 0; i < literal.length; ) {
    if (literal.startsWith('\\(', i)) {
      let depth = 0;
      let j = i + 1;
      for (; j < literal.length; j++) {
        if (literal[j] === '(') depth++;
        else if (literal[j] === ')' && --depth === 0) break;
      }
      const expr = literal.slice(i + 2, j);
      if (!(expr in values)) throw new Error(`${func}: no value for \\(${expr})`);
      out += values[expr];
      i = j + 1;
    } else if (literal.startsWith('\\\\', i)) {
      out += '\\';
      i += 2;
    } else {
      out += literal[i++];
    }
  }
  return out;
}
