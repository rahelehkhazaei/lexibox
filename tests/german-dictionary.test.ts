import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { dictionaryIndex, enrichStored, linkedEntry, lookup, toggleDictionaryWord } from '../src/domain/dictionary';
import type { Lexicon } from '../src/domain/dictionary';
import { exampleKey, offlineExamples, rankExamples, sentenceContext } from '../src/domain/examples';
import { emptyLibrary } from '../src/domain/library';
import { emptyEntry } from '../src/domain/model';
import { compatible, startSession, submit } from '../src/domain/session';
import { studyStamp } from '../src/domain/dates';
import { exportBackup, restoreBackup } from '../src/domain/transfer';

let lexicon: Lexicon;
beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    return new Response(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8'));
  }));
  lexicon = await dictionaryIndex('de');
});
afterAll(() => vi.unstubAllGlobals());

it('searches German and English, recognizes attested inflections, and tolerates German substitutions', async () => {
  expect(lexicon.words.length).toBeGreaterThan(18_000);
  expect(lexicon.search('das Haus')[0].word).toMatchObject({ spelling: 'Haus', language: 'de', gender: 'neuter', ipa: expect.any(String) });
  expect(lexicon.search('house').some(({ word }) => word.spelling === 'Haus')).toBe(true);
  for (const [form, head] of [['Bücher', 'Buch'], ['Haeuser', 'Haus'], ['gegangen', 'gehen']]) {
    expect(lexicon.search(form)[0]).toMatchObject({ word: { spelling: head }, formLabel: expect.any(String) });
    expect(lexicon.resolve(form)[0].word.spelling).toBe(head);
  }
  expect(lexicon.search('strasse')[0].word.spelling).toBe('Straße');
  expect(lexicon.search('Buch')[0].word.ipa).toContain('/buːx/');
  expect(lexicon.search('Guten Morgen')[0].word.meanings).toContain('good morning');
  expect((await lookup('Buch', 'de-AT')).matches[0].spelling).toBe('Buch');
});

it('links German words while preserving their existing meanings, review state and locale', () => {
  const stamp = studyStamp(new Date('2026-12-13T10:00:00Z'), 'UTC');
  const data = emptyLibrary();
  const entry = { ...emptyEntry('de', ''), spelling: 'Buch', meanings: ['my book translation'] };
  const existing = { ...data, entries: [entry], settings: { ...data.settings, language: 'de', dictionaryEnriched: true } };
  const config = { mode: 'production' as const, scope: 'all' as const, language: 'de', collectionId: '', shuffle: false };
  const practiced = submit(startSession(existing, config, stamp), 'Buch', stamp);
  const updated = enrichStored(practiced, lexicon);
  const word = lexicon.search('Buch')[0].word;
  expect(linkedEntry(updated, word)).toMatchObject({ id: entry.id, meanings: entry.meanings, lexicalId: word.lexicalId });
  expect(updated.history).toBe(practiced.history);
  expect(updated.session).toBe(practiced.session);
  expect(restoreBackup(exportBackup(updated)).settings.germanDictionaryEnriched).toBe(true);
  const variant = { ...updated, settings: { ...updated.settings, language: 'de-AT' } };
  const saved = toggleDictionaryWord(variant, word, stamp);
  expect(linkedEntry(saved, word)).toMatchObject({ language: 'de-AT' });
  expect(saved.entries).toHaveLength(2);
  expect(compatible(saved.entries[1], 'production')).toBe(true);
});

it('uses attributed German example pairs and accepts a cloze using a plural form', async () => {
  const candidates = await offlineExamples(exampleKey('de', 'Haus'), 'de');
  expect(candidates.some(({ credit }) => credit?.targetId && credit.englishId)).toBe(true);
  const book = lexicon.search('Buch')[0].word;
  const example = { text: 'Ich lese gern Bücher.', translation: 'I like reading books.' };
  expect(sentenceContext(book, example, lexicon)?.answers).toEqual(['Bücher']);
  const data = emptyLibrary();
  const house = rankExamples(candidates, 'Haus', ['house'], data, lexicon, true, 'de')[0];
  expect(house.translation.toLowerCase()).toContain('house');
});
