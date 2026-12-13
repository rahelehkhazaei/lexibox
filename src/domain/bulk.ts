import { z } from 'zod';
import { normalize } from './answers';
import { emptyEntry } from './model';
import type { Collection, Data, Entry } from './model';
import { decode, entryColumns, importedEntry, parsed, unique, vocabularyDocument } from './transfer';
import { spellingKey } from './vocabulary';

export type ImportFormat = 'csv' | 'json' | 'paste';
export type DuplicatePolicy = 'skip' | 'update' | 'separate';
export type ImportRow = { line: number; entry?: z.infer<typeof importedEntry>; error?: string };
export type ImportPreview = { rows: ImportRow[]; collections: Collection[] };
export type ImportCounts = { imported: number; updated: number; skipped: number; invalid: number };
export const fileLimit = 25 * 1024 * 1024;

const aliases: Record<string, string> = {
  word: 'spelling', russian: 'spelling', russian_word: 'spelling', russian_word_or_expression: 'spelling', original: 'spelling', expression: 'spelling',
  meaning: 'meanings', translation: 'meanings', english: 'meanings', english_meaning: 'meanings', english_meanings: 'meanings',
  collection: 'category', collection_name: 'category',
  example: 'exampleRussian', example_russian: 'exampleRussian', russian_example_sentence: 'exampleRussian',
  example_english: 'exampleEnglish', example_translation: 'exampleEnglish', english_example_translation: 'exampleEnglish',
  stress: 'stressed', stress_marked_spelling: 'stressed', transcription: 'phonetic', phonetic_transcription: 'phonetic',
  phonetics: 'phonetic', phonetic_spelling: 'phonetic', beginner_phonetics: 'phonetic',
  pronunciation: 'phonetic', pronunciation_guide: 'phonetic',
  part_of_speech: 'partOfSpeech', grammatical_information: 'grammar', accepted_answers: 'englishAlternatives',
  alternative_accepted_answers: 'englishAlternatives',
};
const fields = [...entryColumns, 'category', 'exampleRussian', 'exampleEnglish'] as const;
const fieldNames = new Map(fields.map((field) => [field.toLowerCase(), field]));
const lists = new Set(['meanings', 'tags', 'synonyms', 'alternatives', 'englishAlternatives']);
const nested = new Set(['contexts', 'examples', 'source']);

function fieldName(value: string) {
  const label = value.trim().replace(/[\s-]+/gu, '_');
  const alias = label.replace(/([a-z])([A-Z])/gu, '$1_$2').toLowerCase();
  return fieldNames.get(label.toLowerCase()) ?? (Object.hasOwn(aliases, alias) ? aliases[alias] : '');
}

type CsvRow = { line: number; cells: string[]; error?: string };

function parseDelimited(input: string, separator: string): CsvRow[] {
  const source = input.replace(/^\uFEFF/u, '');
  const rows: CsvRow[] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let start = 1;
  let error: string | undefined;
  const append = () => { row.push(cell); cell = ''; closed = false; };
  const appendRow = () => {
    append();
    if (row.some(Boolean) || error) rows.push({ line: start, cells: row, error });
    row = [];
    error = undefined;
    start = line + 1;
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else { cell += char; if (char === '\n' || (char === '\r' && source[i + 1] !== '\n')) line++; }
    } else if (char === separator) append();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      appendRow();
      line++;
    } else if (char === '"' && !cell && !closed) quoted = true;
    else if (char === '"' || closed) error = 'Invalid quoting in this row.';
    else cell += char;
  }
  if (quoted) error = 'This row ends inside a quoted field.';
  appendRow();
  return rows;
}

// Escape formulas for spreadsheets. Double an existing leading apostrophe
// before a formula character so that the original text can be restored.
const formula = /^'*(?:[=+@-]|[\t\r\n])/u;
const unescapeCell = (value: string) => value.startsWith("'") && formula.test(value.slice(1)) ? value.slice(1) : value;

function fieldValues(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Enter a vocabulary object with spelling and English meaning.');
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const field = fieldName(key);
    if (!field) continue;
    if (lists.has(field) && typeof value === 'string') {
      result[field] = value.trim().startsWith('[') ? decode(value) : value.split('|').map((item) => item.trim()).filter(Boolean);
    } else if (nested.has(field) && typeof value === 'string') result[field] = decode(value);
    else result[field] = value;
  }
  const russian = result.exampleRussian;
  const english = result.exampleEnglish;
  if (russian !== undefined || english !== undefined) {
    if (typeof russian !== 'string' || !russian.trim()) throw new Error('Add the Russian example sentence before its translation.');
    if (english !== undefined && typeof english !== 'string') throw new Error('Example translation must be text.');
    if (result.examples !== undefined && !Array.isArray(result.examples)) throw new Error('Examples must be a list.');
    result.examples = [{ text: russian, translation: english ?? '' }, ...(result.examples as unknown[] | undefined ?? [])];
  }
  return result;
}

function validateRow(raw: unknown, line: number): ImportRow {
  try {
    const entry = parsed(importedEntry, fieldValues(raw));
    if (!entry.meanings.some((meaning) => normalize(meaning))) throw new Error('Enter at least one English meaning.');
    return { line, entry };
  } catch (error) {
    return { line, error: error instanceof Error ? error.message : 'Invalid vocabulary entry.' };
  }
}

function csvPreview(text: string, separator: string, inferHeader = false): ImportPreview {
  const rows = parseDelimited(text, separator);
  if (!rows.length) return { rows: [], collections: [] };
  const first = rows[0];
  const mapped = first.cells.map(fieldName);
  const hasHeader = mapped.includes('spelling') || mapped.includes('meanings');
  const headers = inferHeader && !hasHeader ? ['spelling', 'meanings'] : mapped;
  const body = inferHeader && !hasHeader ? rows : rows.slice(1);
  if ((hasHeader && first.error) || !headers.includes('spelling') || !headers.includes('meanings') || !unique(headers.filter(Boolean))) {
    throw new Error('Use a header with distinct spelling and English meaning columns.');
  }
  return {
    collections: [],
    rows: body.map(({ line, cells, error }) => {
      if (error || cells.length !== headers.length) return { line, error: error ?? 'This row has the wrong number of columns.' };
      const values = Object.fromEntries(headers.flatMap((field, i) => field && cells[i] ? [[field, unescapeCell(cells[i])]] : []));
      return validateRow(values, line);
    }),
  };
}

export function previewImport(input: string, format: ImportFormat): ImportPreview {
  const text = input.trim();
  if (format === 'paste') {
    const plain = text.replace(/^```(?:json|csv|tsv|text)?\s*\n([\s\S]*?)\n```$/iu, '$1');
    if (/^[{[]/u.test(plain)) return previewImport(plain, 'json');
    const first = plain.split(/\r?\n/u, 1)[0];
    if (first.includes('\t')) return csvPreview(plain, '\t', true);
    if (first.includes('|') && !first.includes(',')) return csvPreview(plain, '|', true);
    return csvPreview(plain, ',');
  }
  if (format === 'csv') return csvPreview(input, ',');
  const raw = decode(input);
  const file = Array.isArray(raw) ? { entries: raw, collections: [] } : parsed(vocabularyDocument, raw);
  if (!unique(file.collections.map((item) => item.id))) throw new Error('The import repeats a category identifier.');
  return { rows: file.entries.map((entry, i) => validateRow(entry, i + 1)), collections: file.collections };
}

export function classifyRows(data: Data, preview: ImportPreview) {
  const keys = new Set(data.entries.map(spellingKey));
  return preview.rows.map((row) => {
    if (!row.entry) return { ...row, duplicate: false };
    const key = spellingKey({ ...row.entry, language: row.entry.language ?? data.settings.language });
    const duplicate = keys.has(key);
    keys.add(key);
    return { ...row, duplicate };
  });
}

function defaultContext(entry: Entry): Entry['contexts'] {
  const clean = (value: string) => value.normalize('NFD').replace(/[\u0300\u0301]/gu, '').normalize('NFC');
  const escaped = clean(entry.spelling).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const target = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'giu');
  const answers = [entry.spelling, ...entry.alternatives];
  for (const example of entry.examples) {
    if (!example.translation.trim()) continue;
    const sentence = clean(example.text);
    const cloze = sentence.replace(target, '$1___');
    if (cloze !== sentence) return [{ prompt: `Complete “${example.translation}” · ${cloze}`, answers }];
  }
  return [{ prompt: `Recall the ${entry.language === 'ru' ? 'Russian' : 'target-language'} equivalent of “${entry.meanings[0]}”.`, answers }];
}

export function applyImport(data: Data, preview: ImportPreview, policy: DuplicatePolicy, now = new Date()) {
  const counts: ImportCounts = { imported: 0, updated: 0, skipped: 0, invalid: 0 };
  const entries = new Map(data.entries.map((entry) => [entry.id, entry]));
  const keys = new Map<string, string>();
  for (const entry of data.entries) if (!keys.has(spellingKey(entry))) keys.set(spellingKey(entry), entry.id);
  const collections = new Map(data.collections.map((category) => [category.id, category]));
  const categoryKey = (name: string, language: string) => JSON.stringify([language, name.toLowerCase()]);
  const categoriesByName = new Map(data.collections.map((item) => [categoryKey(item.name, item.language), item.id]));
  const categoryMap = new Map(preview.collections.map((category) => [category.id, category]));
  const languages = new Map(data.settings.languages.map((language) => [language.code, language]));
  for (const { entry } of preview.rows) {
    if (!entry) { counts.invalid++; continue; }
    const language = entry.language ?? data.settings.language;
    const key = spellingKey({ ...entry, language });
    const named = entry.id ? entries.get(entry.id) : undefined;
    const duplicateId = named && spellingKey(named) === key ? named.id : keys.get(key);
    if (duplicateId && policy === 'skip') { counts.skipped++; continue; }
    const existing = duplicateId && policy === 'update' ? entries.get(duplicateId) : undefined;
    if (!languages.has(language)) {
      let name = language;
      try { name = new Intl.DisplayNames(['en'], { type: 'language' }).of(language) ?? language; } catch { /* use the tag */ }
      languages.set(language, { code: language, name });
    }
    const { category, collectionId, ...attributes } = entry;
    const importedCategory = collectionId ? categoryMap.get(collectionId) : undefined;
    const categoryName = category || (importedCategory?.language === language ? importedCategory.name : '');
    let targetCollection = existing?.collectionId ?? '';
    if (categoryName) {
      const key = categoryKey(categoryName, language);
      const match = categoriesByName.get(key);
      targetCollection = match ?? (collectionId && !collections.has(collectionId) ? collectionId : crypto.randomUUID());
      if (!match) {
        collections.set(targetCollection, { id: targetCollection, language, name: categoryName });
        categoriesByName.set(key, targetCollection);
      }
    } else if (collectionId === '' || (collectionId && collections.get(collectionId)?.language === language)) {
      targetCollection = collectionId;
    }
    const base = existing ?? emptyEntry(language, targetCollection, now);
    const id = existing?.id ?? (entry.id && !entries.has(entry.id) ? entry.id : base.id);
    const target: Entry = {
      ...base, ...attributes, id, language, collectionId: targetCollection,
      createdAt: existing?.createdAt ?? entry.createdAt ?? base.createdAt,
      updatedAt: existing ? now.toISOString() : entry.updatedAt ?? base.updatedAt,
    };
    const hadGeneratedContext = existing && entry.contexts === undefined
      && JSON.stringify(existing.contexts) === JSON.stringify(defaultContext(existing));
    if (!target.contexts.length || hadGeneratedContext) target.contexts = defaultContext(target);
    entries.set(id, target);
    if (!keys.has(key)) keys.set(key, id);
    if (existing) counts.updated++;
    else counts.imported++;
  }
  return {
    data: counts.imported || counts.updated ? { ...data, entries: [...entries.values()], collections: [...collections.values()], settings: { ...data.settings, languages: [...languages.values()] } } : data,
    counts,
  };
}

const csvColumns = ['spelling', 'meanings', 'language', 'stressed', 'englishAlternatives', 'alternatives', 'synonyms',
  'phonetic', 'ipa', 'partOfSpeech', 'gender', 'grammar', 'inflections', 'aspect', 'partner',
  'exampleRussian', 'exampleEnglish', 'examples', 'contexts', 'category', 'tags', 'notes',
  'difficulty', 'source', 'id', 'collectionId', 'createdAt', 'updatedAt'] as const;

export function exportCsv(data: Data, entries = data.entries): string {
  const quote = (value: string) => `"${(formula.test(value) ? "'" + value : value).replaceAll('"', '""')}"`;
  const categoryNames = new Map(data.collections.map((item) => [item.id, item.name]));
  const rows = entries.map((entry) => {
    const values = csvColumns.map((field): string => {
      if (field === 'category') return categoryNames.get(entry.collectionId) ?? '';
      if (field === 'exampleRussian') return entry.examples[0]?.text ?? '';
      if (field === 'exampleEnglish') return entry.examples[0]?.translation ?? '';
      if (field === 'examples') return entry.examples.length > 1 ? JSON.stringify(entry.examples.slice(1)) : '';
      const value = entry[field];
      if (typeof value === 'string') return value;
      if (Array.isArray(value) && !value.length) return lists.has(field) ? '[]' : '';
      if (Array.isArray(value) && lists.has(field)) {
        const words = value as string[];
        if (words.every((item) => !item.includes('|') && !item.startsWith('['))) return words.join(' | ');
      }
      return JSON.stringify(value);
    });
    return values.map(quote).join(',');
  });
  return '\uFEFF' + [csvColumns.join(','), ...rows].join('\r\n') + '\r\n';
}

export function importTemplate(format: 'csv' | 'json'): string {
  if (format === 'csv') return '\uFEFF' + csvColumns.slice(0, -4).join(',') + '\r\n';
  return JSON.stringify([{
    spelling: 'книга', meanings: ['book'], language: 'ru', stressed: 'кни́га',
    englishAlternatives: [], alternatives: [], synonyms: [], phonetic: 'KNEE-guh', ipa: '[ˈknʲiɡə]', partOfSpeech: 'noun',
    gender: 'feminine', grammar: '', inflections: '', aspect: '', partner: '',
    examples: [{ text: 'Я читаю книгу.', translation: 'I’m reading a book.' }],
    contexts: [{ prompt: 'Complete “I’m reading a book” · Я читаю ___.', answers: ['книгу'] }],
    category: 'Reading', tags: ['reading'], notes: '', difficulty: 'beginner',
    source: { name: '', url: '', license: '' },
  }], null, 2);
}
