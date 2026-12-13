import { z } from 'zod';
import { normalize } from './answers';
import { activitySections, modes, reviewKey } from './model';
import type { Data, Entry } from './model';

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
  examples, contexts, source, tags: words, notes: text.default(''), difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
});
const entryIdentity = z.object({ id, language: code, collectionId: z.union([id, z.literal('')]), createdAt: iso, updatedAt: iso });
const fullEntry = entryFields.extend({ ...entryIdentity.shape, lexicalId: id.optional(), archived: z.boolean().optional() });
export const importedEntry = entryFields.partial().extend({
  ...entryIdentity.partial().shape, spelling, meanings: words.min(1, 'Enter at least one English meaning'),
  englishAlternatives: words.optional(), notes: text.optional(), category: text.trim().optional(),
});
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
  starterCleanupDone: z.boolean().optional(),
  strictYo: z.boolean(), rate: z.number().min(0.5).max(1.5), autoplay: z.boolean(),
  dailyMinutes: count.min(1).max(1_440).optional(), allowances: z.record(code, count.min(1).max(1_440)).optional(),
  dictionaryEnriched: z.boolean().optional(), germanDictionaryEnriched: z.boolean().optional(),
  recentSearches: z.array(text).max(12).optional(), recentGermanSearches: z.array(text).max(12).optional(),
  proficiency: z.enum(['auto','A0','A1','A2','B1','B2','C1','C2']).optional(), exampleHighlights: z.boolean().optional(),
  recentExamples: z.record(id, z.array(id).max(5)).optional(),
  reminder: z.object({ enabled: z.boolean(), time }),
});
const fullData = z.object({
  entries: z.array(fullEntry), collections: z.array(collection), reviews: z.array(review), history: z.array(history),
  study: z.array(z.object({ id, day, language: code, seconds: count.max(86_400) })),
  activity: z.array(z.object({ id, day, section: z.enum(activitySections), seconds: count, sessions: count })).optional(),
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

export function unique(items: string[]): boolean { return new Set(items).size === items.length; }

function validateLinks(data: Data): Data {
  const collections = new Map(data.collections.map((item) => [item.id, item]));
  const entries = new Map(data.entries.map((item) => [item.id, item]));
  const languages = new Set(data.settings.languages.map((item) => item.code));
  const attempts = new Map(data.history.filter((event) => event.kind === 'attempt').map((event) => [event.id, event]));
  const { session } = data;
  if (collections.size !== data.collections.length || entries.size !== data.entries.length
    || languages.size !== data.settings.languages.length || !languages.has(data.settings.language)
    || !unique(data.history.map((item) => item.id))
    || !unique(data.reviews.map((item) => reviewKey(item.entryId, item.mode)))
    || !unique(data.study.map((item) => item.id))
    || !unique((data.activity ?? []).map((item) => item.id))
    || (data.activity ?? []).some((item) => item.id !== JSON.stringify([item.day, item.section]))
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

export function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`${issue.path.join('.') || 'File'}: ${issue.message}.`);
  }
  return result.data;
}

export function readData(raw: unknown): Data { return validateLinks(parsed(fullData, raw)); }

export function exportBackup(data: Data, entries?: ReadonlySet<string>): string {
  const snapshot = entries ? {
    ...data, entries: data.entries.filter((item) => entries.has(item.id)),
    collections: data.collections.filter((item) => data.entries.some((entry) => entries.has(entry.id) && entry.collectionId === item.id)),
    reviews: data.reviews.filter((item) => entries.has(item.entryId)),
    history: data.history.filter((item) => entries.has(item.entryId)), study: [], activity: [], session: null,
  } : data;
  return JSON.stringify({ format, version: 3, kind: 'backup', data: snapshot, statistics: statistics(snapshot) }, null, 2);
}

function statistics(data: Data) {
  const corrected = new Set(data.history.filter((event) => event.kind === 'correction').map((event) => event.attemptId));
  const emptyCounts = () => ({ correctAttempts: 0, incorrectAttempts: 0, firstAttempts: 0, correctFirstAttempts: 0, correctedAttempts: 0 });
  const counts = emptyCounts();
  const byEntry = new Map(data.entries.map((entry) => [entry.id, emptyCounts()]));
  const accuracy = (record: ReturnType<typeof emptyCounts>) => ({
    ...record, firstAttemptAccuracy: record.firstAttempts ? record.correctFirstAttempts / record.firstAttempts : null,
  });
  for (const event of data.history) {
    if (event.kind !== 'attempt') continue;
    const manuallyCorrected = corrected.has(event.id);
    const apply = (record: ReturnType<typeof emptyCounts>) => {
      if (event.evaluation.correct) record.correctAttempts++;
      else record.incorrectAttempts++;
      if (manuallyCorrected) record.correctedAttempts++;
      if (event.first) {
        record.firstAttempts++;
        if (event.evaluation.correct || manuallyCorrected) record.correctFirstAttempts++;
      }
    };
    apply(counts);
    const entry = byEntry.get(event.entryId);
    if (entry) apply(entry);
  }
  return {
    ...accuracy(counts), vocabularyCount: data.entries.length, studySeconds: [...data.study, ...data.activity ?? []].reduce((total, item) => total + item.seconds, 0),
    byEntry: Object.fromEntries([...byEntry].map(([entryId, count]) => [entryId, accuracy(count)])),
  };
}

export function decode(text: string): unknown {
  try { return JSON.parse(text.replace(/^\uFEFF/u, '')); }
  catch { throw new Error('This file is not valid JSON.'); }
}

export function restoreBackup(text: string): Data {
  const payload = parsed(z.object({ format: z.literal(format), version: z.union([z.literal(version), z.literal(2), z.literal(3)]), kind: z.literal('backup'), data: z.unknown() }), decode(text));
  const data = readData(payload.data);
  return { ...data, settings: { ...data.settings, starterCleanupDone: true } };
}

export function exportVocabulary(data: Data): string {
  return JSON.stringify({ format, version, kind: 'vocabulary', entries: data.entries, collections: data.collections }, null, 2);
}

export const vocabularyDocument = z.object({
  format: z.literal(format), version: z.literal(version), kind: z.literal('vocabulary'),
  entries: z.array(z.unknown()), collections: z.array(collection).default([]),
});

export const entryColumns = Object.keys(fullEntry.shape) as (keyof Entry)[];
