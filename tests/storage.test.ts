import { readFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyImport, exportCsv, previewImport } from '../src/domain/bulk';
import { lookup } from '../src/domain/dictionary';
import { studyStamp } from '../src/domain/dates';
import { emptyEntry, modes } from '../src/domain/model';
import { compatible, startSession, submit } from '../src/domain/session';
import { initialData } from './fixtures/starter';
import { exportBackup, exportVocabulary, restoreBackup } from '../src/domain/transfer';
import { deleteEntry, saveEntry } from '../src/domain/vocabulary';

const now = new Date('2026-12-11T14:00:00Z');
const fresh = () => initialData(now);
const stamp = studyStamp(now, 'UTC');
const importVocabulary = (data: ReturnType<typeof fresh>, text: string, type: 'csv' | 'json') =>
  applyImport(data, previewImport(text, type), 'skip', now);

describe('vocabulary and transfer', () => {
  it('has all fourteen bilingual legacy entries in the upgrade fixture', () => {
    const data = fresh();
    expect(data.entries.map((item) => item.spelling)).toEqual([
      'привет', 'спасибо', 'сок', 'вода', 'дом', 'хорошо', 'до свидания', 'здравствуйте', 'меня зовут',
      'как вас зовут', 'очень приятно', 'я из Ирана', 'я живу в Тегеране', 'вы живёте',
    ]);
    expect(data.entries.every((entry) => entry.tags.includes('starter') && entry.meanings.length && entry.examples.length)).toBe(true);
    expect([data.reviews, data.history]).toEqual([[], []]);
  });

  it('creates eligible entries instantly in each mode and preserves history across edits and deletion', () => {
    const entry = { ...emptyEntry('ru', '', now), spelling: 'книга', meanings: ['book'], contexts: [{ prompt: 'Я читаю ___.', answers: ['книгу'] }] };
    const added = saveEntry(fresh(), entry, now);
    expect(modes.every((mode) => compatible(added.entries.at(-1)!, mode))).toBe(true);
    const begun = startSession(added, { mode: 'production', scope: 'all', language: 'ru', collectionId: '', shuffle: false }, stamp);
    const answered = submit(begun, 'привет', stamp);
    const edited = saveEntry(answered, { ...answered.entries[0], meanings: ['hi', 'hello', 'hey'] }, now);
    expect(edited.history).toBe(answered.history);
    expect(edited.entries[0].id).toBe(answered.entries[0].id);
    expect(() => saveEntry(edited, { ...entry, id: 'duplicate', spelling: 'КНИ́ГА!' }, now)).toThrow('already exists');
    const deleted = deleteEntry(edited, edited.entries[0].id, stamp);
    expect(deleted.history).toHaveLength(2);
    expect(deleted.entries.find((item) => item.spelling === 'привет')).toBeUndefined();
    expect(restoreBackup(exportBackup(deleted))).toEqual(deleted);
  });

  it('round-trips JSON and quoted multiline CSV with collections', () => {
    const data = fresh();
    data.entries[0].inflections = 'Line 1\n"Line, 2"';
    data.entries[0].source.license = 'CC BY-SA 4.0';
    const empty = { ...fresh(), collections: [], entries: [] };
    const json = importVocabulary(empty, exportVocabulary(data), 'json');
    const csv = importVocabulary(empty, exportCsv(data), 'csv');
    expect(json.data.entries).toEqual(data.entries);
    expect(csv.data.entries[0]).toEqual({ ...data.entries[0], collectionId: csv.data.collections[0].id });
    expect(csv.counts.imported).toBe(14);
    expect(importVocabulary(json.data, exportVocabulary(data), 'json').counts.skipped).toBe(14);
  });

  it('accepts a minimal AI-export array or simple CSV without fabricating enrichment', () => {
    const result = importVocabulary(fresh(), '[{"spelling":"Buch","language":"de","meanings":["book"]}]', 'json');
    expect(result.data.entries.at(-1)).toMatchObject({ language: 'de', spelling: 'Buch', ipa: '', meanings: ['book'] });
    const csv = importVocabulary(fresh(), 'word,translation\r\nкнига,book|volume\r\n', 'csv');
    expect(csv.data.entries.at(-1)?.meanings).toEqual(['book', 'volume']);
  });

  it('validates malformed rows independently and rejects incompatible backup documents', () => {
    const data = fresh();
    const rows = previewImport('[{"spelling":"книга","meanings":["book"]},{"spelling":3}]', 'json').rows;
    expect(rows[1]).toMatchObject({ line: 2, error: expect.stringContaining('spelling') });
    const csv = previewImport('word,translation\nкнига,"incomplete', 'csv');
    expect(csv.rows[0].error).toContain('quoted');
    expect(() => importVocabulary(data, '{"format":"lexibox","version":2,"kind":"vocabulary","entries":[]}', 'json')).toThrow();
    expect(() => restoreBackup(exportBackup({ ...data, entries: [...data.entries, data.entries[0]] }))).toThrow('duplicate');
    expect(data.entries).toHaveLength(14);
  });
});

describe('offline vocabulary provider', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('searches bundled source in both languages and keeps unavailable fields empty', async () => {
    const raw = await readFile(new URL('../public/dictionary/openrussian.json', import.meta.url), 'utf8');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(raw)));
    const fromEnglish = await lookup('book', 'ru');
    expect(fromEnglish.matches).toContainEqual(expect.objectContaining({
      spelling: 'книга', stressed: 'кни́га', partOfSpeech: 'noun', gender: 'feminine',
      source: expect.objectContaining({ license: 'CC BY-SA 4.0' }),
    }));
    const russian = await lookup('книга', 'ru');
    expect(russian.matches[0]).toMatchObject({ spelling: 'книга' });
    expect(russian.matches[0].ipa).toBeUndefined();
    const starter = await lookup('вода', 'ru');
    expect(starter.matches.some((match) => match.ipa || match.examples?.length)).toBe(false);
    expect(await lookup('livre', 'fr')).toEqual({ matches: [], supported: false, partial: false });
  });
});
