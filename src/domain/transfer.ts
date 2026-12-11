import { z } from 'zod';
import { normalize } from './answers';
import { emptyEntry, modes, reviewKey } from './model';
import type { Data, Entry } from './model';
import { spellingKey } from './vocabulary';

const text = z.string().max(20_000);
const id = z.string().min(1).max(200).refine((value) => !['__proto__', 'constructor', 'prototype'].includes(value));
const code = z.string().regex(/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/u).max(35);
const iso = z.iso.datetime();
const day = z.iso.date();
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);
const words = z.array(text.trim().min(1)).max(500);
const examples = z.array(z.object({ text: text.trim().min(1), translation: text })).max(500);
const contexts = z.array(z.object({ prompt: text.trim().min(1), answers: words.min(1) })).max(500);
const source = z.object({ name: text, url: text, license: text });
const spelling = text.trim().refine((value) => Boolean(normalize(value)), 'Spelling is required');
const entryFields = z.object({
  spelling, stressed: text, meanings: words, synonyms: words, alternatives: words, englishAlternatives: words.default([]), phonetic: text, ipa: text,
  partOfSpeech: text, gender: text, grammar: text, inflections: text, aspect: text, partner: text,
  examples, contexts, source, tags: words, difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
});
const entryIdentity = z.object({ id, language: code, collectionId: z.union([id, z.literal('')]), createdAt: iso, updatedAt: iso });
const fullEntry = entryFields.extend(entryIdentity.shape);
const importedEntry = entryFields.partial().extend({ ...entryIdentity.partial().shape, spelling });
const collection = z.object({ id, language: code, name: text.trim().min(1) });
const stamp = z.object({
  at: iso, day,
  zone: text.refine((value) => {
    try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
  }),
});
const mode = z.enum(modes);
const grade = z.enum(['again', 'hard', 'good', 'easy']);
const box = z.number().int().min(1).max(5);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const review = z.object({ entryId: id, mode, box, dueDay: day, lastPromotion: stamp.nullable(), lapses: count, lastReviewed: stamp });
const eventFields = { id, entryId: id, mode, stamp };
const attempt = z.object({
  ...eventFields, kind: z.literal('attempt'), sessionId: id, answer: text, first: z.boolean(), assisted: z.boolean(), contextIndex: z.number().int().nonnegative().optional(),
  evaluation: z.object({
    verdict: z.enum(['exact', 'synonym', 'alternative', 'spelling', 'grammar', 'incorrect', 'forgotten']),
    correct: z.boolean(), explanation: text,
  }),
});
const history = z.discriminatedUnion('kind', [
  attempt,
  z.object({ ...eventFields, kind: z.literal('review'), attemptId: id, grade, before: box.nullable(), after: box, dueDay: day, advanced: z.boolean() }),
  z.object({ ...eventFields, kind: z.literal('correction'), attemptId: id, answer: text, acceptedForFuture: z.boolean() }),
]);
const settings = z.object({
  theme: z.enum(['light', 'dark', 'system']), language: code,
  languages: z.array(z.object({ code, name: text.trim().min(1) })).min(1).max(100),
  strictYo: z.boolean(), rate: z.number().min(0.5).max(1.5), autoplay: z.boolean(),
  dailyMinutes: count.min(1).max(1_440), allowances: z.record(code, count.min(1).max(1_440)),
  reminder: z.object({ enabled: z.boolean(), time }),
});
const fullData = z.object({
  entries: z.array(fullEntry), collections: z.array(collection), reviews: z.array(review), history: z.array(history),
  study: z.array(z.object({ id, day, language: code, seconds: count.max(86_400) })),
  settings,
  session: z.object({
    id, config: z.object({
      mode, scope: z.enum(['due', 'difficult', 'all', 'collection']), language: code,
      collectionId: z.union([id, z.literal('')]), shuffle: z.boolean(),
    }),
    queue: z.array(z.object({ entryId: id, retry: z.boolean() })), cursor: count, attempt: attempt.nullable(),
    input: text, hintUsed: z.boolean().optional(), grade, first: z.record(id, z.boolean()),
    status: z.enum(['active', 'paused', 'complete']), startedAt: iso,
  }).nullable(),
});

const format = 'lexibox';
const version = 1;

function unique(items: string[]): boolean { return new Set(items).size === items.length; }

function validateLinks(data: Data): Data {
  const collections = new Map(data.collections.map((item) => [item.id, item]));
  const entries = new Map(data.entries.map((item) => [item.id, item]));
  const languages = new Set(data.settings.languages.map((item) => item.code));
  const attempts = new Map(data.history.filter((event) => event.kind === 'attempt').map((event) => [event.id, event]));
  const { session } = data;
  if (collections.size !== data.collections.length || entries.size !== data.entries.length
    || languages.size !== data.settings.languages.length || !languages.has(data.settings.language)
    || !unique(data.entries.map(spellingKey)) || !unique(data.history.map((item) => item.id))
    || !unique(data.reviews.map((item) => reviewKey(item.entryId, item.mode)))
    || !unique(data.study.map((item) => item.id))
    || data.collections.some((item) => !languages.has(item.language))
    || data.entries.some((item) => !languages.has(item.language) || (item.collectionId && collections.get(item.collectionId)?.language !== item.language))
    || data.reviews.some((item) => !entries.has(item.entryId))
    || data.study.some((item) => !languages.has(item.language) || item.id !== JSON.stringify([item.day, item.language]))
    || data.history.some((item) => {
      if (item.kind === 'attempt') return false;
      const previous = attempts.get(item.attemptId);
      return previous?.entryId !== item.entryId || previous.mode !== item.mode;
    })) throw new Error('The backup contains duplicate identifiers or invalid references.');
  if (session && (!languages.has(session.config.language)
    || session.queue.some((item) => entries.get(item.entryId)?.language !== session.config.language)
    || session.cursor > session.queue.length
    || (session.status === 'complete') !== (session.cursor === session.queue.length)
    || (session.attempt && (session.attempt.sessionId !== session.id || session.attempt.mode !== session.config.mode
      || session.attempt.entryId !== session.queue[session.cursor]?.entryId
      || JSON.stringify(attempts.get(session.attempt.id)) !== JSON.stringify(session.attempt))))) {
    throw new Error('The backup contains an invalid session.');
  }
  return data;
}

function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`${issue.path.join('.') || 'File'}: ${issue.message}.`);
  }
  return result.data;
}

export function readData(raw: unknown): Data { return validateLinks(parsed(fullData, raw)); }

export function exportBackup(data: Data): string {
  return JSON.stringify({ format, version, kind: 'backup', data }, null, 2);
}

function decode(text: string): unknown {
  try { return JSON.parse(text.replace(/^\uFEFF/u, '')); }
  catch { throw new Error('This file is not valid JSON.'); }
}

export function restoreBackup(text: string): Data {
  const payload = parsed(z.object({ format: z.literal(format), version: z.literal(version), kind: z.literal('backup'), data: z.unknown() }), decode(text));
  return readData(payload.data);
}

export function exportVocabulary(data: Data): string {
  return JSON.stringify({ format, version, kind: 'vocabulary', entries: data.entries, collections: data.collections }, null, 2);
}

function parseCsv(input: string): string[][] {
  const source = input.replace(/^\uFEFF/u, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  const append = () => { row.push(cell); cell = ''; closed = false; };
  const appendRow = () => { append(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === ',') append();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      appendRow();
    } else if (char === '"' && !cell && !closed) quoted = true;
    else if (char === '"' || closed) throw new Error('Invalid quoting in the CSV file.');
    else cell += char;
  }
  if (quoted) throw new Error('The CSV file ends inside a quoted field.');
  appendRow();
  return rows;
}

const csvFields = Object.keys(fullEntry.shape) as (keyof Entry)[];
const arrayFields = ['meanings', 'synonyms', 'alternatives', 'englishAlternatives', 'examples', 'contexts', 'tags'];
const nestedFields = ['examples', 'contexts', 'source'];

export function exportCsv(data: Data): string {
  const fields = [...csvFields, 'collection' as const];
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  return [fields.join(','), ...data.entries.map((entry) => {
    const values = fields.map((field) => {
      if (field === 'collection') return data.collections.find((item) => item.id === entry.collectionId)?.name ?? '';
      const value = entry[field];
      return typeof value === 'string' ? value : JSON.stringify(value);
    });
    return values.map(quote).join(',');
  })].join('\r\n') + '\r\n';
}

function csvEntries(input: string) {
  const [header, ...records] = parseCsv(input);
  const fields = header?.map((field) => field.trim());
  if (!fields?.length || !unique(fields) || !fields.some((field) => ['spelling', 'word', 'original'].includes(field))) {
    throw new Error('CSV needs a unique spelling, word, or original column.');
  }
  return records.map((row, i) => {
    if (row.length !== fields.length) throw new Error(`CSV row ${i + 2} has the wrong number of columns.`);
    const value = Object.fromEntries(fields.map((field, j) => [field, row[j]]));
    const result: Record<string, unknown> = {
      spelling: value.spelling ?? value.word ?? value.original,
      collection: value.collection,
    };
    for (const field of csvFields) {
      const fieldValue = value[field] ?? (field === 'meanings' ? value.translation : undefined);
      if (!fieldValue) continue;
      if (nestedFields.includes(field) || (arrayFields.includes(field) && fieldValue.trim().startsWith('['))) result[field] = decode(fieldValue);
      else if (arrayFields.includes(field)) result[field] = fieldValue.split('|').map((item) => item.trim()).filter(Boolean);
      else result[field] = fieldValue;
    }
    return result;
  });
}

const vocabulary = z.object({
  format: z.literal(format), version: z.literal(version), kind: z.literal('vocabulary'),
  entries: z.array(importedEntry.extend({ collection: text.optional() })), collections: z.array(collection).default([]),
});

export function importVocabulary(data: Data, input: string, type: 'csv' | 'json', now = new Date()) {
  const raw = type === 'csv' ? csvEntries(input) : decode(input);
  const file = parsed(vocabulary, Array.isArray(raw) ? { format, version, kind: 'vocabulary', entries: raw } : raw);
  const entries = new Map(data.entries.map((item) => [spellingKey(item), item]));
  const identifiers = new Set(data.entries.map((item) => item.id));
  const collections = [...data.collections];
  const languages = [...data.settings.languages];
  const addLanguage = (language: string) => {
    if (!languages.some(({ code }) => code === language)) {
      const name = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'code' }).of(language) ?? language;
      languages.push({ code: language, name });
    }
  };
  const addCollection = (name: string, language: string, preferred?: string) => {
    addLanguage(language);
    const existing = collections.find((item) => item.language === language && item.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing.id;
    const id = preferred && !collections.some((item) => item.id === preferred) ? preferred : crypto.randomUUID();
    collections.push({ id, language, name });
    return id;
  };
  if (!unique(file.collections.map((item) => item.id))) throw new Error('The import repeats a collection identifier.');
  const collectionIds = new Map(file.collections.map((item) => [item.id, addCollection(item.name, item.language, item.id)]));
  let added = 0;
  let duplicates = 0;
  for (const record of file.entries) {
    const { collection, ...entry } = record;
    const language = entry.language ?? data.settings.language;
    addLanguage(language);
    const key = spellingKey({ ...entry, language });
    if (entries.has(key)) { duplicates++; continue; }
    const candidateCollection = entry.collectionId ? collectionIds.get(entry.collectionId) ?? entry.collectionId : '';
    const collectionId = collection?.trim() ? addCollection(collection.trim(), language)
      : collections.some((item) => item.id === candidateCollection && item.language === language) ? candidateCollection : '';
    const template = emptyEntry(language, collectionId, now);
    const id = entry.id && !identifiers.has(entry.id) ? entry.id : template.id;
    const clean = { ...template, ...entry, id, language, collectionId };
    entries.set(key, clean);
    identifiers.add(id);
    added++;
  }
  return { data: { ...data, entries: [...entries.values()], collections, settings: { ...data.settings, languages } }, added, duplicates };
}
