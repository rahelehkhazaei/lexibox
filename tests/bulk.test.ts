import { describe, expect, it } from 'vitest';
import { applyImport, classifyRows, exportCsv, importTemplate, previewImport } from '../src/domain/bulk';
import { studyStamp } from '../src/domain/dates';
import { emptyLibrary, matchBox, migrateStarterLibrary } from '../src/domain/library';
import { mergeBackup } from '../src/domain/mergeBackup';
import { emptyEntry, modes } from '../src/domain/model';
import type { Data, Mode } from '../src/domain/model';
import { compatible, currentEntry, next, startSession, submit } from '../src/domain/session';
import { exportBackup, restoreBackup } from '../src/domain/transfer';
import { deleteEntries, saveEntry } from '../src/domain/vocabulary';
import { initialData } from './fixtures/starter';

const now = new Date('2026-12-11T12:00:00Z');
const stamp = studyStamp(now, 'UTC');
const ingest = (json: string, data = emptyLibrary()) => applyImport(data, previewImport(json, 'json'), 'skip', now).data;
const train = (data: Data, answer: string, mode: Mode = 'production', at = stamp) => {
  const started = startSession(data, { mode, scope: 'all', language: 'ru', collectionId: '', shuffle: false }, at);
  return next(submit(started, answer, at), at);
};

it('initializes an empty library and upgrades only unchanged and unstudied starter records', async () => {
  expect(emptyLibrary()).toMatchObject({ entries: [], collections: [], history: [], reviews: [] });
  const old = initialData(now);
  delete old.settings.starterCleanupDone;
  const studied = train(old, 'привет');
  studied.entries[1] = { ...studied.entries[1], meanings: ['thank you very much'] };
  const entry = { ...emptyEntry('ru', '', now), spelling: 'книга', meanings: ['book'] };
  const custom = saveEntry(studied, entry, now);
  const upgraded = await migrateStarterLibrary(custom);
  expect(upgraded.entries.map((item) => item.spelling)).toEqual(['привет', 'спасибо', 'книга']);
  expect(upgraded.entries[1].meanings).toEqual(['thank you very much']);
  expect(upgraded.history).toEqual(studied.history);
  expect(upgraded.reviews).toEqual(studied.reviews);
  expect(upgraded.session?.queue.every((question) => upgraded.entries.some((item) => item.id === question.entryId))).toBe(true);
  expect(await migrateStarterLibrary(upgraded)).toBe(upgraded);
  const unused = initialData(now);
  delete unused.settings.starterCleanupDone;
  expect(await migrateStarterLibrary(unused)).toMatchObject({ entries: [], collections: [] });
});

describe('bulk vocabulary', () => {
  it('previews Cyrillic CSV and reports invalid rows independently', () => {
    const preview = previewImport('\uFEFFrussian word,english meaning,category,notes\r\n"кни́га",book,Чтение,"Коротко, слово"\r\nслово,,Чтение,\r\nлишняя,строка,here\r\nокно,window,Дом,', 'csv');
    expect(preview.rows.map((row) => row.line)).toEqual([2, 3, 4, 5]);
    expect(preview.rows[0].entry).toMatchObject({ spelling: 'кни́га', meanings: ['book'], notes: 'Коротко, слово' });
    expect(preview.rows[1].error).toContain('meanings');
    expect(preview.rows[2].error).toContain('wrong number');
    const result = applyImport(emptyLibrary(), preview, 'skip', now);
    expect(result.counts).toEqual({ imported: 2, updated: 0, skipped: 0, invalid: 2 });
    expect(result.data.collections.map((category) => category.name)).toEqual(['Чтение', 'Дом']);
  });

  it('reads TSV, pipe-delimited paste and fenced JSON offline', () => {
    expect(previewImport('книга\tbook\nокно\twindow', 'paste').rows[1].entry?.spelling).toBe('окно');
    expect(previewImport('книга | book', 'paste').rows[0].entry?.meanings).toEqual(['book']);
    const fenced = '```json\n[{"word":"снег","english_meaning":"snow"}]\n```';
    expect(previewImport(fenced, 'paste').rows[0].entry?.spelling).toBe('снег');
    expect(previewImport(importTemplate('csv'), 'csv').rows).toEqual([]);
    expect(previewImport(importTemplate('json'), 'json').rows[0].entry?.spelling).toBe('книга');
  });

  it('skips, updates and imports separate duplicates while protecting reviewed entries', () => {
    const data = train(ingest('[{"spelling":"книга","meanings":["book"],"notes":"my note"}]'), 'книга');
    const input = previewImport('[{"spelling":"КНИ́ГА","meanings":["volume"]},{"spelling":"окно","meanings":["window"]},{"spelling":"ОКНО","meanings":["window frame"]},{"spelling":7}]', 'json');
    expect(classifyRows(data, input).map((row) => row.duplicate)).toEqual([true, false, true, false]);
    const skipped = applyImport(data, input, 'skip', now);
    expect(skipped.counts).toEqual({ imported: 1, updated: 0, skipped: 2, invalid: 1 });
    const updated = applyImport(data, input, 'update', now);
    expect(updated.counts).toEqual({ imported: 1, updated: 2, skipped: 0, invalid: 1 });
    expect(updated.data.entries[0]).toMatchObject({ id: data.entries[0].id, meanings: ['volume'], notes: 'my note' });
    expect(updated.data.entries[0].contexts[0].prompt).toContain('volume');
    expect(updated.data.reviews).toBe(data.reviews);
    expect(updated.data.history).toBe(data.history);
    const separate = applyImport(data, input, 'separate', now);
    expect(separate.counts).toEqual({ imported: 3, updated: 0, skipped: 0, invalid: 1 });
    expect(new Set(separate.data.entries.map((item) => item.id)).size).toBe(4);
    expect(restoreBackup(exportBackup(separate.data))).toEqual(separate.data);
    expect(() => saveEntry(separate.data, { ...separate.data.entries[1], notes: 'editable duplicate' }, now)).not.toThrow();
  });

  it('imports 5,000 rows and supplies context to minimal entries', () => {
    const data = emptyLibrary();
    const lines = Array.from({ length: 5_000 }, (_, i) => `слово ${i},word ${i},Category ${i % 7}`);
    const preview = previewImport(['spelling,meanings,category', ...lines].join('\n'), 'csv');
    const result = applyImport(data, preview, 'skip', now);
    expect(result.counts).toEqual({ imported: 5_000, updated: 0, skipped: 0, invalid: 0 });
    expect(result.data.entries.every((entry) => entry.contexts.length === 1)).toBe(true);
    expect(result.data.collections).toHaveLength(7);
  });

  it('gives a minimal import the six existing training modes and an example-based cloze where available', () => {
    const data = ingest('[{"spelling":"книга","meanings":["book"],"exampleRussian":"Книга и ещё книга.","exampleEnglish":"A book and another book."}]');
    expect(data.entries[0].contexts[0]).toMatchObject({ prompt: expect.stringContaining('___ и ещё ___.'), answers: ['книга'] });
    for (const mode of modes) {
      expect(compatible(data.entries[0], mode)).toBe(true);
      const word = mode === 'production' || mode === 'context' || mode === 'spelling' ? 'книга' : 'book';
      expect(train(data, word, mode).reviews[0]).toMatchObject({ mode, box: 2 });
    }
  });

  it('round-trips CSV punctuation, multiline Cyrillic notes and diverse attributes', () => {
    const data = ingest(JSON.stringify([{
      spelling: 'осень', stressed: 'о́сень', meanings: ['fall | autumn', 'autumn'],
      englishAlternatives: ['the fall'], alternatives: ['осенняя пора'], ipa: '[ˈosʲɪnʲ]', phonetic: 'OH-seen',
      gender: 'feminine', partOfSpeech: 'noun', grammar: 'Inanimate', tags: ['время', 'сезон'],
      notes: '=example\nс кавычками: "осень"', category: 'Сезоны',
      examples: [{ text: 'Наступила осень.', translation: 'Autumn has arrived.' }, { text: 'Осень.', translation: 'Autumn.' }],
      contexts: [{ prompt: 'Наступила ___.', answers: ['осень'] }],
    }]));
    const csv = exportCsv(data);
    expect(csv).toContain("'=example");
    const result = applyImport(emptyLibrary(), previewImport(csv, 'csv'), 'separate', now);
    expect(result.data.entries).toEqual(data.entries);
    expect(result.data.collections).toEqual(data.collections);
  });
});

describe('backup and library operations', () => {
  it('validates version 1 and version 2 backups and includes scoped learning statistics', () => {
    const a = train(ingest('[{"spelling":"книга","meanings":["book"]},{"spelling":"окно","meanings":["window"]}]'), 'книга');
    const old = JSON.parse(exportBackup(a));
    old.version = 1;
    delete old.statistics;
    delete old.data.entries[0].notes;
    delete old.data.settings.starterCleanupDone;
    expect(restoreBackup(JSON.stringify(old))).toEqual(a);
    const selection = new Set([a.entries[0].id]);
    const contents = exportBackup(a, selection);
    const file = JSON.parse(contents);
    expect(file).toMatchObject({ version: 2, statistics: { correctAttempts: 1, incorrectAttempts: 0, firstAttemptAccuracy: 1 } });
    expect(restoreBackup(contents)).toMatchObject({ entries: [a.entries[0]], reviews: a.reviews, history: a.history, session: null });
    file.data.reviews[0].entryId = 'nonexistent';
    expect(() => restoreBackup(JSON.stringify(file))).toThrow('invalid references');
  });

  it('merges without duplicating matching entries or history, and retains the latest review schedule', () => {
    const original = ingest('[{"spelling":"книга","meanings":["book"]}]');
    const local = train(original, 'wrong');
    expect(mergeBackup(local, restoreBackup(exportBackup(local))).history).toHaveLength(2);
    const later = studyStamp(new Date('2026-12-14T12:00:00Z'), 'UTC');
    const reviewed = train(original, 'книга', 'production', later);
    const incoming = ingest('[{"spelling":"окно","meanings":["window"],"category":"Nouns"}]', reviewed);
    const merged = mergeBackup(local, restoreBackup(exportBackup(incoming)));
    expect(merged.entries.map((entry) => entry.spelling)).toEqual(['книга', 'окно']);
    expect(merged.history).toHaveLength(4);
    expect(merged.reviews[0]).toEqual(reviewed.reviews[0]);
    expect(merged.session).toBe(local.session);
    expect(mergeBackup(merged, restoreBackup(exportBackup(incoming)))).toEqual(merged);
    expect(restoreBackup(exportBackup(merged))).toEqual(merged);
  });

  it('filters boxes across modes and deletes multiple words without removing attempts', () => {
    const input = ingest('[{"spelling":"книга","meanings":["book"]},{"spelling":"окно","meanings":["window"]}]');
    const reviewed = train(input, 'книга');
    expect([...matchBox(reviewed, '2', 'any')!]).toEqual([input.entries[0].id]);
    expect([...matchBox(reviewed, 'unassessed', 'recognition')!]).toEqual(input.entries.map((item) => item.id));
    const after = deleteEntries(reviewed, new Set(input.entries.map((item) => item.id)), stamp);
    expect(after).toMatchObject({ entries: [], reviews: [], history: reviewed.history, session: { status: 'complete' } });
    expect(currentEntry(after)).toBeUndefined();
  });
});
