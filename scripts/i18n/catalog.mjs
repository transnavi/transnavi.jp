// Scoped English translation catalogue stored under src/i18n/en/.
//
// Layout:
//   src/i18n/en/common.json        strings shared across 2+ scopes & link-map
//   src/i18n/en/clinics.json       /clinics/ and /clinics/<id>/
//   src/i18n/en/glossary.json      /glossary/ and /glossary/<id>/
//   src/i18n/en/library.json       /library/ and /library/<slug>/
//   src/i18n/en/tags.json          /tags/ and /tags/<slug>/
//   src/i18n/en/pages/<slug>.json  one small file per top-level content page
//
// Every scope file is a plain sorted { "Japanese": "English" } JSON object so
// human editors and PRs only touch the single file for the page they edit.
import fs from 'node:fs';
import path from 'node:path';

export const CATALOG_DIR = 'src/i18n/en';

const COLLECTION_SCOPES = new Set(['clinics', 'glossary', 'library', 'tags']);

export function routeToScope(route) {
  const clean = route.replace(/^\/|\/$/g, '');
  if (!clean) return 'pages/home';
  const first = clean.split('/')[0];
  if (COLLECTION_SCOPES.has(first)) return first;
  return `pages/${first}`;
}

export function scopeToFile(scope, dir = CATALOG_DIR) {
  return path.join(dir, `${scope}.json`);
}

function walkJson(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkJson(full));
    else if (entry.name.endsWith('.json')) files.push(full);
  }
  return files.sort();
}

export function loadCatalog(dir = CATALOG_DIR) {
  const scopes = new Map();
  const flat = new Map();
  const files = walkJson(dir);
  // Load common.json first so any scope-local entry takes precedence if needed.
  const ordered = [
    ...files.filter((f) => path.relative(dir, f) === 'common.json'),
    ...files.filter((f) => path.relative(dir, f) !== 'common.json'),
  ];
  for (const file of ordered) {
    const rel = path.relative(dir, file).split(path.sep).join('/').replace(/\.json$/, '');
    const entries = JSON.parse(fs.readFileSync(file, 'utf8'));
    scopes.set(rel, entries);
    for (const [k, v] of Object.entries(entries)) flat.set(k, v);
  }
  return { scopes, flat };
}

export function writeScope(scope, entries, dir = CATALOG_DIR) {
  const file = scopeToFile(scope, dir);
  const keys = Object.keys(entries);
  if (!keys.length) {
    if (fs.existsSync(file)) fs.rmSync(file);
    return;
  }
  const sorted = Object.fromEntries(keys.sort((a, b) => a.localeCompare(b, 'ja')).map((k) => [k, entries[k]]));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
}

// Given Map<scope, Set<key>>, place keys shared by 2+ scopes (or already in
// 'common') into 'common', and keys unique to one scope into that scope.
// Returns Map<key, targetScope>.
export function assignScopes(scopeKeySets) {
  const owners = new Map();
  for (const [scope, keys] of scopeKeySets.entries()) {
    for (const key of keys) {
      let set = owners.get(key);
      if (!set) {
        set = new Set();
        owners.set(key, set);
      }
      set.add(scope);
    }
  }
  const keyToScope = new Map();
  for (const [key, set] of owners.entries()) {
    if (set.has('common') || set.size > 1) keyToScope.set(key, 'common');
    else keyToScope.set(key, [...set][0]);
  }
  return keyToScope;
}

// Write the entire scoped catalogue from a flat Map<key, translation> and
// Map<key, scope>, automatically pruning dead keys and removing empty files.
export function writeScopedCatalog(flat, keyToScope, dir = CATALOG_DIR) {
  const byScope = new Map();
  for (const [key, scope] of keyToScope.entries()) {
    if (!flat.has(key)) continue;
    let bucket = byScope.get(scope);
    if (!bucket) {
      bucket = {};
      byScope.set(scope, bucket);
    }
    bucket[key] = flat.get(key);
  }
  // Remove stale files no longer referenced by any scope.
  for (const file of walkJson(dir)) {
    const scope = path.relative(dir, file).split(path.sep).join('/').replace(/\.json$/, '');
    if (!byScope.has(scope)) fs.rmSync(file);
  }
  for (const [scope, entries] of byScope.entries()) {
    writeScope(scope, entries, dir);
  }
  return byScope;
}
