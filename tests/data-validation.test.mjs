// Data-layer invariants, runnable without a build: node --test tests/
// Catches schema drift in the hand-edited JSON/YAML before it silently breaks
// the search index, tag pages, citations or glossary cross-links.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import yaml from 'js-yaml';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const glossary = JSON.parse(read('src/data/glossary.json'));
const clinics = JSON.parse(read('src/data/clinics.json'));
const works = JSON.parse(read('src/data/works.json'));
const pageTags = JSON.parse(read('src/data/page-tags.json'));
const references = yaml.load(read('src/data/references.yml'));
const citationPages = yaml.load(read('src/data/citation-pages.yml'));

// Scoped English translation files under src/i18n/en/**/*.json.
function loadEnglishScopes(dir = new URL('../src/i18n/en', import.meta.url)) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const child = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, new URL(`${dir.href.replace(/\/?$/, '/')}`));
    if (entry.isDirectory()) result.push(...loadEnglishScopes(child));
    else if (entry.name.endsWith('.json')) {
      result.push({ name: child.pathname.split('/src/i18n/en/')[1], entries: JSON.parse(fs.readFileSync(child, 'utf8')) });
    }
  }
  return result;
}
const englishScopes = loadEnglishScopes();
const enTranslations = Object.assign({}, ...englishScopes.map((s) => s.entries));

// Controlled tag vocabulary, extracted from the TAGS literal in tag-taxonomy.ts
// (the file is TypeScript, so we parse the keys instead of importing it).
const taxonomySrc = read('src/data/tag-taxonomy.ts');
const tagsBlock = taxonomySrc.slice(taxonomySrc.indexOf('export const TAGS'));
const TAG_LABELS = new Set([...tagsBlock.matchAll(/^\s+'?([^':\n]+)'?:\s*\{\s*slug:/gm)].map((m) => m[1]));

test('tag taxonomy extraction found the vocabulary', () => {
  assert.ok(TAG_LABELS.size >= 20, `only extracted ${TAG_LABELS.size} tags`);
  assert.ok(TAG_LABELS.has('ホルモン療法'));
});

test('glossary ids are unique and well-formed', () => {
  const ids = glossary.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate glossary id');
  for (const id of ids) assert.match(id, /^[a-z0-9][a-z0-9-]*$/, `bad id: ${id}`);
});

test('glossary seeAlso ids resolve and never self-reference', () => {
  const ids = new Set(glossary.map((e) => e.id));
  for (const e of glossary) {
    for (const ref of e.seeAlso ?? []) {
      assert.ok(ids.has(ref), `${e.id}: unknown seeAlso "${ref}"`);
      assert.notEqual(ref, e.id, `${e.id}: seeAlso references itself`);
    }
  }
});

test('glossary tags come from the controlled vocabulary', () => {
  for (const e of glossary) {
    for (const t of e.tags ?? []) assert.ok(TAG_LABELS.has(t), `${e.id}: off-vocabulary tag "${t}"`);
  }
});

test('page-tags routes are well-formed and tags come from the vocabulary', () => {
  for (const [route, info] of Object.entries(pageTags)) {
    assert.match(route, /^\/[a-z0-9-]+\/$/, `bad route key: ${route}`);
    assert.ok(info.title, `${route}: missing title`);
    assert.ok(info.tags?.length, `${route}: no tags`);
    for (const t of info.tags) assert.ok(TAG_LABELS.has(t), `${route}: off-vocabulary tag "${t}"`);
  }
});

test('every citation key on every page exists in references.yml', () => {
  for (const [route, keys] of Object.entries(citationPages)) {
    for (const k of keys ?? []) assert.ok(references[k], `${route}: unknown reference key "${k}"`);
  }
});

test('references have a title and url', () => {
  for (const [key, r] of Object.entries(references)) {
    assert.ok(r.title, `${key}: missing title`);
    assert.ok(r.url, `${key}: missing url`);
  }
});

test('clinic records have unique ids and the fields the pages render', () => {
  const ids = clinics.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate clinic id');
  for (const c of clinics) {
    assert.ok(c.name, `${c.id}: missing name`);
    assert.ok(c.prefecture, `${c.id}: missing prefecture`);
    assert.ok(c.verificationStatus, `${c.id}: missing verificationStatus`);
    if (!c.closed) assert.ok(c.services?.length, `${c.id}: no services`);
  }
});

test('a confirmed clinic says when its own site was read', () => {
  for (const c of clinics) {
    assert.ok(['要確認', '確認済み', '閉院'].includes(c.verificationStatus), `${c.id}: unknown verificationStatus "${c.verificationStatus}"`);
    if (c.verificationStatus === '確認済み') assert.match(c.verifiedAt ?? '', /^\d{4}-\d{2}-\d{2}$/, `${c.id}: verifiedAt`);
    else assert.equal(c.verifiedAt, undefined, `${c.id}: verifiedAt without 確認済み`);
  }
});

test('reports name their source and carry a well-formed date and link', () => {
  for (const c of clinics) {
    for (const r of c.reports ?? []) {
      assert.ok(r.text?.trim(), `${c.id}: empty report`);
      assert.ok(r.source?.trim(), `${c.id}: report without a source`);
      if (r.date) assert.match(r.date, /^\d{4}(-\d{2}(-\d{2})?)?$/, `${c.id}: report date`);
      if (r.url) assert.ok(URL.canParse(r.url), `${c.id}: report url`);
    }
  }
});

test('closed clinics keep their place and nothing to act on', () => {
  for (const c of clinics.filter((clinic) => clinic.closed)) {
    assert.match(c.closed.confirmedAt, /^\d{4}-\d{2}-\d{2}$/, `${c.id}: closed.confirmedAt`);
    if (c.closed.date) assert.match(c.closed.date, /^\d{4}(-\d{2}(-\d{2})?)?$/, `${c.id}: closed.date`);
    if (c.closed.source) assert.ok(URL.canParse(c.closed.source), `${c.id}: closed.source`);
    assert.equal(c.phone, undefined, `${c.id}: a closed clinic lists no phone`);
    assert.deepEqual(c.urls, [], `${c.id}: a closed clinic lists no links`);
    assert.deepEqual(c.services, [], `${c.id}: a closed clinic lists no services`);
    assert.equal(c.notes, '', `${c.id}: a closed clinic keeps no notes`);
    assert.equal(c.reports, undefined, `${c.id}: a closed clinic keeps no reports`);
    assert.equal(c.verificationStatus, '閉院', `${c.id}: verificationStatus`);
  }
});

test('work records have unique ids and renderable fields', () => {
  const categories = new Set(['music', 'film', 'manga', 'novel', 'tv-drama', 'tv-anime', 'game', 'bishojo-game']);
  const ids = works.map((work) => work.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate work id');
  for (const work of works) {
    assert.match(work.id, /^[a-z0-9][a-z0-9-]*$/, `bad work id: ${work.id}`);
    assert.ok(work.title, `${work.id}: missing title`);
    assert.ok(categories.has(work.category), `${work.id}: unknown category "${work.category}"`);
    assert.ok(work.year === null || Number.isInteger(work.year), `${work.id}: invalid year`);
    assert.ok(work.url === null || URL.canParse(work.url), `${work.id}: invalid url`);
    assert.ok(work.creators === undefined || (Array.isArray(work.creators) && work.creators.every(Boolean)), `${work.id}: invalid creators`);
    assert.ok(work.aliases === undefined || (Array.isArray(work.aliases) && work.aliases.every(Boolean)), `${work.id}: invalid aliases`);
    assert.ok(work.poster === undefined || work.poster === null || work.poster.startsWith('/') || URL.canParse(work.poster), `${work.id}: invalid poster`);
  }
});

test('every work record has a local poster image', () => {
  for (const work of works) {
    assert.match(work.poster ?? '', /^\/images\/works\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/, `${work.id}: missing local poster`);
    assert.ok(fs.existsSync(new URL(`../public${work.poster}`, import.meta.url)), `${work.id}: poster file does not exist`);
  }
});

test('domestic clinic addresses, where present, match the record locality', () => {
  for (const c of clinics) {
    if (!c.address || c.country) continue; // overseas addresses are romanised — checked below
    // Imported addresses vary: some start with 〒, some omit the prefecture and
    // start at city level. Require the prefecture or the record's city to
    // appear, which still catches a pasted address from the wrong region.
    const ok =
      c.address.includes(c.prefecture) ||
      c.address.includes(c.prefecture.replace(/[都道府県]$/, '')) ||
      (c.city && c.address.includes(c.city));
    assert.ok(ok, `${c.id}: address "${c.address}" matches neither ${c.prefecture} nor ${c.city ?? '(no city)'}`);
  }
});

test('overseas clinics carry country + city, and group under their country', () => {
  for (const c of clinics) {
    if (!c.country) continue;
    assert.ok(c.city, `${c.id}: overseas clinic missing city`);
    // Overseas records put the country in `prefecture` too, so the list groups
    // them under a country heading instead of scattering them among prefectures.
    assert.equal(c.prefecture, c.country, `${c.id}: prefecture should equal country for overseas`);
    assert.ok(c.id.startsWith('srs-overseas-'), `${c.id}: overseas id should be namespaced srs-overseas-*`);
  }
});

// The English catalogue lives in scoped JSON files under src/i18n/en/.
test('English scopes have no duplicate keys across files', () => {
  assert.ok(englishScopes.length >= 10, `expected scoped files under src/i18n/en/, got ${englishScopes.length}`);
  const seen = new Map();
  for (const { name, entries } of englishScopes) {
    for (const key of Object.keys(entries)) {
      assert.ok(!seen.has(key), `duplicate key in ${name} and ${seen.get(key)}: ${JSON.stringify(key)}`);
      seen.set(key, name);
    }
  }
});

test('English translations keep the placeholders of their key', () => {
  const placeholders = (value) => (value.match(/\{\d+\}/g) ?? []).sort().join(',');
  for (const [key, value] of Object.entries(enTranslations)) {
    assert.equal(placeholders(value), placeholders(key), `placeholders differ: ${JSON.stringify(key)} -> ${JSON.stringify(value)}`);
  }
});

test('English translations are English', () => {
  // A translation may quote a Japanese word it is explaining (一人称「僕」), so
  // the test is on how much of the string stayed Japanese, not on whether any
  // of it did.
  const japanese = /[ぁ-んァ-ヶ一-龠]/g;
  for (const [key, value] of Object.entries(enTranslations)) {
    assert.ok(value.trim(), `empty translation for ${JSON.stringify(key)}`);
    // A key that is only a URL has nothing to translate and comes back as it is.
    if (!/^https?:\/\/\S+$/.test(key.trim())) {
      assert.notEqual(value.trim(), key.trim(), `untranslated: ${JSON.stringify(key)}`);
    }
    const share = (value.match(japanese) ?? []).length / [...value].length;
    assert.ok(share < 0.35, `mostly Japanese: ${JSON.stringify(key)} -> ${JSON.stringify(value)}`);
  }
});
