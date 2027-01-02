// Builds a static English mirror in dist/en from the rendered Japanese site.
// Translations live in scoped JSON files under src/i18n/en/, so ordinary builds
// make no network requests and PRs only touch the single file for their page.
// Run `npm run translate:en` after Japanese copy changes.
import fs from 'node:fs';
import path from 'node:path';
import { HTMLElement, TextNode, parse } from 'node-html-parser';
import { CATALOG_DIR, assignScopes, loadCatalog, routeToScope, writeScopedCatalog } from './i18n/catalog.mjs';
import { catalogKeyOf, fillTemplate, retemplatize, templatize } from './i18n/templates.mjs';
import { translateBatch, translationModel } from './i18n/translate.mjs';

const DIST = 'dist';
const EN_DIR = path.join(DIST, 'en');
const UPDATE = process.argv.includes('--update');
const PRUNE = process.argv.includes('--prune');
const retranslateArg = process.argv.find((arg) => arg === '--retranslate' || arg.startsWith('--retranslate='));
const RETRANSLATE = Boolean(retranslateArg);
const RETRANSLATE_SCOPE = retranslateArg?.includes('=') ? retranslateArg.split('=')[1] : null;

const JAPANESE = /[ぁ-んァ-ヶ一-龠々〆〤]/;
const SKIP_TEXT = new Set(['SCRIPT', 'STYLE', 'SVG', 'CODE', 'PRE', 'NOSCRIPT', 'TEMPLATE', 'RT', 'RP']);
const HTML_ATTRS = new Set(['alt', 'aria-label', 'content', 'placeholder', 'title', 'value']);

const { flat: catalog } = loadCatalog(CATALOG_DIR);

const glossary = JSON.parse(fs.readFileSync('src/data/glossary.json', 'utf8'));
const glossaryEnglish = Object.fromEntries(glossary.map((entry) => [entry.term, entry.translations.en]));
const clinics = JSON.parse(fs.readFileSync('src/data/clinics.json', 'utf8'));
const clinicNames = new Set(clinics.flatMap((clinic) => [clinic.name, clinic.displayName].filter(Boolean)));
const works = JSON.parse(fs.readFileSync('src/data/works.json', 'utf8'));
const workEnglish = Object.fromEntries(
  works.map((work) => {
    const alias = (work.aliases || []).find((value) => /[A-Za-z]/.test(value));
    return [work.title, alias ? `${alias} (${work.title})` : work.title];
  }),
);

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(file));
    else files.push(file);
  }
  return files;
}

const japaneseHtmlFiles = () => walk(DIST).filter((file) => file.endsWith('.html') && !file.startsWith(`${EN_DIR}${path.sep}`));
const keyOf = (value) => value.replace(/\s+/g, ' ').trim();
const needsTranslation = (value) => JAPANESE.test(value);

function originalRoute(file) {
  const relative = path.relative(DIST, file).split(path.sep).join('/');
  if (relative === 'index.html') return '/';
  return `/${relative.replace(/index\.html$/, '')}`;
}

// `data-search` blobs are never translated as monolithic strings; they are
// rebuilt from the translated DOM after rendering. Works table sort/initial
// keys stay in Japanese order as well.
function translatableAttribute(name, value, element = null) {
  if (name === 'data-search') return false;
  const worksTableValue = element?.closest('[data-works-db]') && ['data-sort-title', 'data-initial'].includes(name);
  return needsTranslation(value) && !worksTableValue && (HTML_ATTRS.has(name) || name.startsWith('data-'));
}

function visitText(node, callback, blocked = false) {
  if (node instanceof TextNode) {
    if (!blocked) callback(node);
    return;
  }
  if (!(node instanceof HTMLElement)) return;
  const language = node.getAttribute('lang');
  const nextBlocked = blocked || SKIP_TEXT.has(node.tagName) || Boolean(language && language !== 'ja');
  for (const child of node.childNodes) visitText(child, callback, nextBlocked);
}

function visitJsonStrings(value, callback, key = '') {
  if (typeof value === 'string') {
    if (needsTranslation(value) && !['url', 'href', 'id'].includes(key)) callback(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) visitJsonStrings(item, callback, key);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [childKey, child] of Object.entries(value)) visitJsonStrings(child, callback, childKey);
  }
}

function jsonScripts(root) {
  return root.querySelectorAll('script[type="application/json"], script[type="application/ld+json"]');
}

function isDerivedKey(key) {
  return key in glossaryEnglish || clinicNames.has(key) || key in workEnglish || key.startsWith('作者：');
}

// Collect all translatable strings grouped by their target scope, plus a
// sample rendered string for every catalog key (for templatized keys).
function collectScopedStrings() {
  const scopeKeySets = new Map();
  const samples = new Map();

  const record = (scope, rawValue) => {
    const value = keyOf(rawValue);
    if (!value || !needsTranslation(value) || isDerivedKey(value)) return;
    // Title / arrow suffixes decompose into their base string in translationOf.
    if (value.endsWith(' - とらんすナビ')) {
      record(scope, value.slice(0, -' - とらんすナビ'.length));
      return;
    }
    const key = catalogKeyOf(value);
    if (!samples.has(key)) samples.set(key, value);
    let set = scopeKeySets.get(scope);
    if (!set) {
      set = new Set();
      scopeKeySets.set(scope, set);
    }
    set.add(key);
  };

  for (const file of japaneseHtmlFiles()) {
    const scope = routeToScope(originalRoute(file));
    const root = parse(fs.readFileSync(file, 'utf8'));
    // Elements with data-en supply their own English directly.
    for (const element of root.querySelectorAll('[data-en]')) element.set_content('');
    visitText(root, (node) => record(scope, node.text));
    for (const element of root.querySelectorAll('*')) {
      for (const [name, value] of Object.entries(element.attributes)) {
        if (translatableAttribute(name, value, element)) record(scope, value);
      }
    }
    for (const script of jsonScripts(root)) {
      try {
        visitJsonStrings(JSON.parse(script.text), (v) => record(scope, v));
      } catch {
        // Malformed optional data block stays untouched.
      }
    }
    for (const noscript of root.querySelectorAll('noscript')) {
      const fragment = parse(noscript.text);
      visitText(fragment, (node) => record(scope, node.text));
      for (const element of fragment.querySelectorAll('*')) {
        for (const [name, value] of Object.entries(element.attributes)) {
          if (translatableAttribute(name, value, element)) record(scope, value);
        }
      }
    }
  }

  const linkMapFile = path.join(DIST, 'link-map.json');
  if (fs.existsSync(linkMapFile)) {
    visitJsonStrings(JSON.parse(fs.readFileSync(linkMapFile, 'utf8')), (v) => record('common', v));
  }

  const keyToScope = assignScopes(scopeKeySets);
  return { samples, keyToScope };
}

function makeBatches(values, maxCharacters = 6000, maxStrings = 25) {
  const batches = [];
  let batch = [];
  let size = 0;
  for (const value of values) {
    const added = value.length + 32;
    if (batch.length && (size + added > maxCharacters || batch.length >= maxStrings)) {
      batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(value);
    size += added;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

async function updateCatalog(samples, keyToScope) {
  const shouldTranslate = (key) => {
    if (RETRANSLATE) {
      return !RETRANSLATE_SCOPE || keyToScope.get(key) === RETRANSLATE_SCOPE;
    }
    return !catalog.has(key);
  };
  const missing = [...samples.keys()].filter(shouldTranslate).sort((a, b) => a.localeCompare(b, 'ja'));
  if (!missing.length) {
    if (PRUNE) {
      const byScope = writeScopedCatalog(catalog, keyToScope, CATALOG_DIR);
      console.log(`english: pruned catalog across ${byScope.size} scopes (${samples.size} active strings)`);
    } else {
      console.log(`english: translation catalog is current (${samples.size} strings)`);
    }
    return;
  }

  const batches = makeBatches(missing.map((key) => samples.get(key)));
  console.log(`english: translating ${missing.length} strings in ${batches.length} batches with ${translationModel()}`);
  const keyOfSample = new Map(missing.map((key) => [samples.get(key), key]));
  let next = Number(process.env.TRANSNAVI_RESUME_BATCH ?? 0);
  let completed = next;

  async function worker() {
    while (next < batches.length) {
      const index = next++;
      const batch = batches[index];
      const translated = await translateBatch(batch);
      batch.forEach((source, i) => {
        const key = keyOfSample.get(source);
        const values = templatize(source)?.values;
        const templated = key === source ? null : retemplatize(translated[i], values ?? []);
        if (templated) catalog.set(key, templated);
        else catalog.set(source, translated[i]);
      });
      completed++;
      writeScopedCatalog(catalog, keyToScope, CATALOG_DIR);
      if (completed % 10 === 0 || completed === batches.length) {
        console.log(`english: translated ${completed}/${batches.length} batches`);
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(4, batches.length) }, () => worker()));
  } finally {
    const byScope = writeScopedCatalog(catalog, keyToScope, CATALOG_DIR);
    console.log(`english: wrote ${samples.size} translations across ${byScope.size} scope files in ${CATALOG_DIR} (${completed}/${batches.length} batches)`);
  }
}

const translationOf = (value) => {
  const key = keyOf(value);
  if (key.endsWith(' - とらんすナビ')) return `${translationOf(key.slice(0, -' - とらんすナビ'.length))} - TransNavi`;
  if (key.endsWith(' →')) {
    const base = key.slice(0, -' →'.length);
    if (catalog.has(key)) return catalog.get(key);
    return `${translationOf(base)} →`;
  }
  if (key in glossaryEnglish) return glossaryEnglish[key];
  if (key in workEnglish) return workEnglish[key];
  if (key.startsWith('作者：')) return `Creator: ${key.slice('作者：'.length)}`;
  const templated = templatize(key);
  if (templated) {
    const stored = catalog.get(templated.template);
    if (stored) return fillTemplate(stored, templated.values);
  }
  const translated = catalog.get(key) ?? key;
  if (clinicNames.has(key) && translated !== key) return `${translated} (${key})`;
  return translated;
};

const escapeText = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function capitalizeFirstWord(element) {
  let found = false;
  function visit(node) {
    if (found) return;
    if (node instanceof TextNode) {
      const index = node.text.search(/[A-Za-z]/);
      if (index === -1) return;
      found = true;
      const firstLetter = node.text[index];
      if (firstLetter === firstLetter.toLowerCase()) {
        node.rawText = escapeText(
          `${node.text.slice(0, index)}${firstLetter.toUpperCase()}${node.text.slice(index + 1)}`,
        );
      }
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    for (const child of node.childNodes) visit(child);
  }
  visit(element);
}

function conciseDescription(value, maximum = 160) {
  const normalized = keyOf(value);
  if (normalized.length <= maximum) return normalized;
  const candidate = normalized.slice(0, maximum - 1);
  const boundary = Math.max(candidate.lastIndexOf('. '), candidate.lastIndexOf('; '), candidate.lastIndexOf(' '));
  const end = boundary >= Math.floor(maximum * 0.65) ? boundary : candidate.length;
  return `${candidate.slice(0, end).replace(/[,:;.!?\s]+$/, '')}…`;
}

function textWithSpaces(element) {
  const parts = [];
  visitText(element, (node) => {
    const text = keyOf(node.text);
    if (text) parts.push(text);
  });
  return keyOf(parts.join(' '));
}

function rebuildSearchAttributes(root) {
  for (const item of root.querySelectorAll('[data-filter-item][data-search]')) {
    if (item.closest('[data-works-db]')) continue;
    const parts = [
      textWithSpaces(item),
      keyOf(item.getAttribute('title') ?? ''),
      keyOf(item.getAttribute('data-regions') ?? ''),
      keyOf(item.getAttribute('data-scope') ?? ''),
      keyOf(item.getAttribute('data-type') ?? ''),
    ].filter(Boolean);
    item.setAttribute('data-search', parts.join(' '));
  }
}

function polishEnglishInterface(root) {
  root.querySelectorAll('main h1, main h2, main h3, main h4, main h5, main h6').forEach(capitalizeFirstWord);
  rebuildSearchAttributes(root);

  for (const selector of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) {
    const meta = root.querySelector(selector);
    const content = meta?.getAttribute('content');
    if (meta && content) meta.setAttribute('content', conciseDescription(content));
  }

  for (const link of root.querySelectorAll('a[href="https://db.transnavi.jp/ja/"]')) {
    link.setAttribute('href', 'https://db.transnavi.jp/en/');
  }

  const licenseNote = root.querySelector('.footer-license-note');
  licenseNote?.set_content(
    'For details, see <a href="/en/data/">Citing and reusing the data</a>. If a page lists a different source or license, follow the terms shown on that page.',
  );
}

function replaceTextNode(node) {
  const raw = node.text;
  const source = keyOf(raw);
  const shouldTranslate = needsTranslation(source) || catalog.has(source);
  const rendered = shouldTranslate ? translationOf(source) : raw.trim();
  const polished = rendered
    .replace(/。/g, '.')
    .replace(/、/g, ', ')
    .replace(/「/g, '“')
    .replace(/」/g, '”')
    .replace(/『/g, '‘')
    .replace(/』/g, '’')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/・/g, ' · ');
  if (!shouldTranslate && polished === raw.trim()) return;
  const leading = raw.match(/^\s*/)?.[0] ?? '';
  const trailing = raw.match(/\s*$/)?.[0] ?? '';
  node.rawText = escapeText(`${leading}${polished}${trailing}`);
}

function addInlineWordSpacing(root) {
  const containers = root.querySelectorAll(
    'p, li, dd, dt, blockquote, figcaption, summary, h1, h2, h3, h4, h5, h6, .page-disclaimer',
  );
  for (const container of containers) {
    const textNodes = [];
    visitText(container, (node) => {
      if (node.text) textNodes.push(node);
    });
    for (let index = 1; index < textNodes.length; index++) {
      const previous = textNodes[index - 1];
      const current = textNodes[index];
      if (/\s$/.test(previous.text) || /^\s/.test(current.text)) continue;
      if (/[\p{L}\p{N}.!?,:;)\]”’]$/u.test(previous.text) && /^[\p{L}\p{N}(“‘]/u.test(current.text)) {
        current.rawText = ` ${current.rawText}`;
      }
    }
  }
}

function localizePath(value) {
  if (!value.startsWith('/') || value.startsWith('/en/')) return value;
  const match = value.match(/^([^?#]*)([?#].*)?$/);
  const pathname = match?.[1] ?? value;
  const suffix = match?.[2] ?? '';
  if (pathname !== '/' && path.posix.extname(pathname)) return value;
  return `/en${pathname}${suffix}`;
}

function localizeAbsoluteUrl(value) {
  try {
    const url = new URL(value);
    if (url.hostname !== 'transnavi.jp') return value;
    const localized = localizePath(`${url.pathname}${url.search}${url.hash}`);
    return localized === `${url.pathname}${url.search}${url.hash}` ? value : new URL(localized, url.origin).toString();
  } catch {
    return value;
  }
}

function translateJson(value, key = '') {
  if (typeof value === 'string') {
    if (['url', 'href'].includes(key)) return value.startsWith('/') ? localizePath(value) : localizeAbsoluteUrl(value);
    if (key === 'inLanguage') return 'en';
    if (value.startsWith('https://transnavi.jp/')) return localizeAbsoluteUrl(value);
    return needsTranslation(value) ? translationOf(value) : value;
  }
  if (Array.isArray(value)) return value.map((item) => translateJson(item, key));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, translateJson(child, childKey)]));
  }
  return value;
}

function setMeta(root, selector, attribute, value) {
  root.querySelector(selector)?.setAttribute(attribute, value);
}

function translateHtml(file) {
  const route = originalRoute(file);
  const englishRoute = `/en${route}`;
  const root = parse(fs.readFileSync(file, 'utf8'));
  const refresh = root.querySelector('meta[http-equiv="refresh"]');
  let redirectTarget = null;
  if (refresh) {
    const content = refresh.getAttribute('content') || '';
    const match = content.match(/^(.*?url=)(.*)$/i);
    if (match) {
      redirectTarget = localizePath(match[2]);
      refresh.setAttribute('content', `${match[1]}${redirectTarget}`);
    }
  }

  for (const element of root.querySelectorAll('[data-en]')) {
    element.set_content(escapeText(element.getAttribute('data-en')));
    element.removeAttribute('data-en');
  }

  visitText(root, replaceTextNode);
  for (const element of root.querySelectorAll('*')) {
    for (const [name, value] of Object.entries(element.attributes)) {
      if (translatableAttribute(name, value, element)) element.setAttribute(name, translationOf(value));
    }
    if (element.hasAttribute('href')) element.setAttribute('href', localizePath(element.getAttribute('href')));
    if (element.hasAttribute('action')) element.setAttribute('action', localizePath(element.getAttribute('action')));
  }

  for (const script of jsonScripts(root)) {
    try {
      script.set_content(JSON.stringify(translateJson(JSON.parse(script.text))));
    } catch {
      // Leave malformed optional data unchanged.
    }
  }

  for (const noscript of root.querySelectorAll('noscript')) {
    const fragment = parse(noscript.text);
    visitText(fragment, replaceTextNode);
    for (const element of fragment.querySelectorAll('*')) {
      for (const [name, value] of Object.entries(element.attributes)) {
        if (translatableAttribute(name, value, element)) element.setAttribute(name, translationOf(value));
      }
      if (element.hasAttribute('href')) element.setAttribute('href', localizePath(element.getAttribute('href')));
    }
    noscript.set_content(fragment.toString());
  }

  addInlineWordSpacing(root);
  polishEnglishInterface(root);

  root.querySelector('html')?.setAttribute('lang', 'en');
  setMeta(root, 'meta[http-equiv="content-language"]', 'content', 'en');
  setMeta(root, 'meta[property="og:locale"]', 'content', 'en_US');
  setMeta(root, 'meta[property="og:url"]', 'content', new URL(englishRoute, 'https://transnavi.jp').toString());

  const canonical = new URL(redirectTarget || englishRoute, 'https://transnavi.jp').toString();
  const japanese = new URL(route, 'https://transnavi.jp').toString();
  root.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical);
  root.querySelector('link[rel="alternate"][hreflang="ja"]')?.setAttribute('href', japanese);
  root.querySelector('link[rel="alternate"][hreflang="en"]')?.setAttribute('href', canonical);
  root.querySelector('link[rel="alternate"][hreflang="x-default"]')?.setAttribute('href', japanese);

  const languageSwitch = root.querySelector('.language-switch');
  if (languageSwitch) {
    languageSwitch.setAttribute('href', route);
    languageSwitch.setAttribute('lang', 'ja');
    languageSwitch.setAttribute('hreflang', 'ja');
    languageSwitch.setAttribute('aria-label', 'View this page in Japanese');
    languageSwitch.set_content('日本語');
  }
  root.querySelector('.furigana-toggle')?.remove();

  const mainColumn = root.querySelector('#main-content .main-col');
  if (mainColumn) {
    mainColumn.insertAdjacentHTML(
      'afterbegin',
      `<aside class="translation-note">This site provides information about Japan. The <a href="${route}" hreflang="ja">Japanese version</a> is the authoritative version of this page. Please refer to it as well, especially for current medical, legal, and cost information.</aside>`,
    );
  }

  const relative = path.relative(DIST, file);
  const output = path.join(EN_DIR, relative);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, root.toString());
  return output;
}

function sectionLabel(route) {
  if (route === '/en/') return 'Home';
  if (route.startsWith('/en/clinics')) return 'Clinics';
  if (route.startsWith('/en/glossary')) return 'Glossary';
  if (route.startsWith('/en/library')) return 'Library';
  if (route.startsWith('/en/resources')) return 'Links';
  if (route.startsWith('/en/map')) return 'Map';
  if (route.startsWith('/en/support')) return 'Support';
  if (route.startsWith('/en/works') || route.startsWith('/en/bibliography')) return 'Books and media';
  return 'Guide';
}

function englishSearchSynonyms() {
  const result = {};
  for (const entry of glossary) {
    const forms = [entry.translations.en, entry.abbr, ...(entry.aliases || [])]
      .filter((value) => typeof value === 'string' && /[A-Za-z]/.test(value) && !needsTranslation(value))
      .map(keyOf)
      .filter(Boolean);
    const unique = [...new Set(forms)];
    for (const form of unique) {
      const alternatives = unique.filter((candidate) => candidate.toLowerCase() !== form.toLowerCase());
      if (alternatives.length) result[form.toLowerCase()] = alternatives;
    }
  }
  return result;
}

function buildEnglishSearch(files) {
  const entries = [];
  for (const file of files) {
    const root = parse(fs.readFileSync(file, 'utf8'));
    const main = root.querySelector('main');
    const heading = main?.querySelector('h1');
    if (!main || !heading) continue;
    main.querySelector('.breadcrumbs')?.remove();
    main.querySelector('.back-top')?.remove();
    main.querySelector('.translation-note')?.remove();
    main.querySelectorAll('script, style, rt, rp').forEach((element) => element.remove());
    const relative = path.relative(EN_DIR, file).split(path.sep).join('/');
    const route = relative === 'index.html' ? '/en/' : `/en/${relative.replace(/index\.html$/, '')}`;
    entries.push({
      u: route,
      t: textWithSpaces(heading),
      k: sectionLabel(route),
      x: textWithSpaces(main).slice(0, 1600),
    });
  }
  fs.writeFileSync(path.join(EN_DIR, 'search-index.json'), JSON.stringify(entries));
  fs.writeFileSync(path.join(EN_DIR, 'search-synonyms.json'), JSON.stringify(englishSearchSynonyms()));
  console.log(`english: search index contains ${entries.length} pages`);
}

function buildEnglishLinkMap() {
  const source = path.join(DIST, 'link-map.json');
  if (!fs.existsSync(source)) return;
  const data = translateJson(JSON.parse(fs.readFileSync(source, 'utf8')));
  const prefixId = (value) => (typeof value === 'string' ? localizePath(value) : value);
  for (const node of [...(data.nodes || []), ...(data.terms || [])]) node.id = prefixId(node.id);
  for (const link of [...(data.links || []), ...(data.termLinks || [])]) {
    link.source = prefixId(link.source);
    link.target = prefixId(link.target);
  }
  data.pagerank = Object.fromEntries(Object.entries(data.pagerank || {}).map(([key, value]) => [prefixId(key), value]));
  fs.writeFileSync(path.join(EN_DIR, 'link-map.json'), JSON.stringify(data));
}

function extendSitemap() {
  const file = path.join(DIST, 'sitemap.xml');
  if (!fs.existsSync(file)) return;
  let xml = fs.readFileSync(file, 'utf8');
  xml = xml.replace(/  <url><loc>https:\/\/transnavi\.jp\/en\/[^<]*<\/loc>.*?<\/url>\n?/g, '');
  const records = [...xml.matchAll(/  <url><loc>([^<]+)<\/loc>(.*?)<\/url>/g)].map((match) => ({ loc: match[1], rest: match[2] }));
  const english = records
    .map(({ loc, rest }) => `  <url><loc>${localizeAbsoluteUrl(loc)}</loc>${rest}</url>`)
    .join('\n');
  xml = xml.replace('</urlset>', `${english ? `${english}\n` : ''}</urlset>`);
  fs.writeFileSync(file, xml);
}

const { samples, keyToScope } = collectScopedStrings();
if (UPDATE || PRUNE) await updateCatalog(samples, keyToScope);

const missing = [...samples.keys()].filter((key) => !catalog.has(key));
if (missing.length) {
  fs.writeFileSync(path.join(DIST, 'en-missing-translations.json'), `${JSON.stringify(missing, null, 2)}\n`);
  console.error(`english: ${missing.length} translations are missing. Run npm run translate:en.`);
  for (const key of missing) console.error(`  [${keyToScope.get(key)}] ${JSON.stringify(key)}`);
  process.exit(1);
}

if (fs.existsSync(EN_DIR)) fs.rmSync(EN_DIR, { recursive: true });
const englishFiles = japaneseHtmlFiles().map(translateHtml);
buildEnglishSearch(englishFiles);
buildEnglishLinkMap();
extendSitemap();
console.log(`english: generated ${englishFiles.length} pages in ${EN_DIR}`);
