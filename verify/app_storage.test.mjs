// Every store the Linux plugin keeps on disk is under the app's own ID:
// $XDG_DATA_HOME or $XDG_CACHE_HOME, then flutter_inappwebview/<app-id>/.
//
// Rung 5 (a test over source text): a path is built by string or
// std::filesystem::path concatenation that no type describes. Upstream's
// container roots had no app ID, so every app on the plugin shared one
// containers folder: two apps naming a container alike shared its cookies and
// storage, and no uninstall could remove one app's sites. On iOS, macOS and
// Android the OS already gives each app its own folder, so only Linux is read.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { root, stripComments } from './settings_seam.mjs';

const linux = 'flutter_inappwebview_linux/linux';

// Each store: its file and the function that builds its path.
export const stores = {
  credentials: {
    file: `${linux}/credential_database.cc`,
    from: /std::string CredentialDatabase::getIndexPath\(/,
  },
  content_rule_lists: {
    file: `${linux}/content_blocker/content_rule_list_store.cc`,
    from: /WebKitUserContentFilterStore\* content_rule_list_store\(\)/,
  },
  content_filters: {
    file: `${linux}/content_blocker/content_blocker_handler.cc`,
    from: /ContentBlockerHandler::ContentBlockerHandler\(/,
  },
  container_data: {
    file: `${linux}/container_session_cache.cc`,
    from: /std::filesystem::path container_data_root\(\)/,
  },
  container_cache: {
    file: `${linux}/container_session_cache.cc`,
    from: /std::filesystem::path container_cache_root\(\)/,
  },
};

// Where the plugin reads upstream's shared folders, only to move a container
// out of them into the app's own.
export const legacy = {
  container_adopt: {
    file: `${linux}/container_session_cache.cc`,
    from: /void adopt_legacy_container\(/,
  },
};

// The plugin's folder as a path component: "…/flutter_inappwebview…" in a
// string, or "flutter_inappwebview" joined with std::filesystem::path's `/`.
const pluginDir = /"[^"\n]*\/flutter_inappwebview\b[^"\n]*"|\/\s*"flutter_inappwebview"|"flutter_inappwebview"\s*\//g;
const appId = /\bapp_id\w*\b|\bresolve_application_id_sanitized\s*\(/;

function bodyRange(code, from) {
  const start = code.search(from);
  assert.ok(start >= 0, `no function matches ${from}`);
  const open = code.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}' && --depth === 0) return [open, i + 1];
  }
  throw new Error('unbalanced');
}

// The stores whose path does not take the app ID, and the places a path
// under the plugin's folder is built outside a listed store.
export function shared(sources) {
  const bodies = new Map();
  const missing = [];
  for (const [name, { file, from }] of Object.entries(stores)) {
    const code = stripComments(sources[file]);
    const [a, b] = bodyRange(code, from);
    const body = code.slice(a, b);
    assert.ok(body.match(pluginDir), `${name}: no path under flutter_inappwebview in its body`);
    if (!appId.test(body)) missing.push(name);
    bodies.set(file, [...(bodies.get(file) ?? []), [a, b]]);
  }
  for (const { file, from } of Object.values(legacy)) {
    const range = bodyRange(stripComments(sources[file]), from);
    bodies.set(file, [...(bodies.get(file) ?? []), range]);
  }
  const unlisted = [];
  for (const [file, src] of Object.entries(sources)) {
    const code = stripComments(src);
    for (const m of code.matchAll(pluginDir)) {
      const inStore = (bodies.get(file) ?? []).some(([a, b]) => m.index >= a && m.index < b);
      if (!inStore) unlisted.push(`${file}:${code.slice(0, m.index).split('\n').length}`);
    }
  }
  return { missing, unlisted };
}

const native = /\.(cc|h)$/;
function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (native.test(e.name)) yield p;
  }
}

const tree = () => Object.fromEntries(
  [...walk(join(root, linux))].map((p) => [relative(root, p), readFileSync(p, 'utf8')]),
);

test('every Linux store is under the app ID', () => {
  assert.deepEqual(shared(tree()), { missing: [], unlisted: [] });
});

test("caught: upstream's container roots, shared by every app", () => {
  const sources = tree();
  const file = stores.container_data.file;
  const planted = sources[file].replace(
    /(std::filesystem::path container_(data|cache)_root\(\) \{)[\s\S]*?\n\}/g,
    (_, head, kind) => `${head}
  const char* xdg = std::getenv("XDG_${kind.toUpperCase()}_HOME");
  if (xdg && *xdg) {
    return std::filesystem::path(xdg) / "flutter_inappwebview" / "containers";
  }
  const char* home = std::getenv("HOME");
  return std::filesystem::path(home ? home : "/tmp") / ".local" / "share" /
         "flutter_inappwebview" / "containers";
}`,
  );
  assert.notEqual(planted, sources[file], 'the upstream roots must be put back');
  assert.deepEqual(shared({ ...sources, [file]: planted }), {
    missing: ['container_data', 'container_cache'],
    unlisted: [],
  });
});

test('caught: a new store under the plugin folder no check lists', () => {
  const sources = tree();
  const file = `${linux}/in_app_webview/in_app_webview.cc`;
  const planted = `${sources[file]}
std::string page_icon_dir() {
  return std::string(g_get_user_cache_dir()) + "/flutter_inappwebview/icons";
}
`;
  const { unlisted } = shared({ ...sources, [file]: planted });
  assert.equal(unlisted.length, 1);
  assert.match(unlisted[0], new RegExp(`^${file}:\\d+$`));
});
