// Variable parts of a rendered string — counts, dates and phone numbers —
// change with the data but never with the language, so they are lifted out of
// the English catalogue key. 「153件」 and 「154件」 share one entry, and adding
// a clinic no longer leaves a string untranslated. House numbers stay put — an
// address is content, and is translated whole.
const ISO_DATE = /(?<![\d-])\d{4}-\d{2}-\d{2}(?![\d-])/;
const COUNT = /\d[\d,]*(?=\s?(?:件|語|サイト|ページ|人|団体|校|冊))/;
const PHONE = /(?<![\d-])\d{2,4}-\d{2,4}-\d{3,4}(?![\d-])/;
const PHONE_LINE = /^(?:電話|TEL|Tel)/;
const SENTENCE = /。/;

export const variablePattern = (value) => {
  const parts = [ISO_DATE];
  if (!SENTENCE.test(value)) parts.push(COUNT);
  if (PHONE_LINE.test(value)) parts.push(PHONE);
  return new RegExp(parts.map((part) => part.source).join('|'), 'g');
};

export function templatize(value) {
  const values = [];
  const template = value.replace(variablePattern(value), (match) => `{${values.push(match) - 1}}`);
  if (!values.length || values.includes('1')) return null;
  if (!template.replace(/\{\d+\}/g, '').trim()) return null;
  return { template, values };
}

export const fillTemplate = (template, values) =>
  template.replace(/\{(\d+)\}/g, (match, index) => values[Number(index)] ?? match);

export const catalogKeyOf = (value) => templatize(value)?.template ?? value;

export function retemplatize(translated, values) {
  let out = translated;
  for (const [index, value] of values.entries()) {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const at = new RegExp(`(?<![\\d,])${escaped}(?![\\d,])`);
    if (!at.test(out)) return null;
    out = out.replace(at, `{${index}}`);
  }
  return out;
}
