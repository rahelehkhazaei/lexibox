import { readFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import { Lexicon, enrichStored, linkedEntry, toggleDictionaryWord } from '../src/domain/dictionary';
import { lemmasFor, offlineExamples, rankExamples, rememberExample, sentenceContext, senseFit } from '../src/domain/examples';
import { emptyLibrary } from '../src/domain/library';
import { emptyEntry } from '../src/domain/model';
import { ActivityClock, activityStats, addActivity, dateWindow } from '../src/domain/study';
import { candidates, startSession } from '../src/domain/session';
import { exportBackup, restoreBackup } from '../src/domain/transfer';
import { studyStamp } from '../src/domain/dates';

let lexicon: Lexicon;
beforeAll(async () => {
  const bundle = JSON.parse(await readFile(new URL('../public/dictionary/openrussian.json', import.meta.url), 'utf8'));
  lexicon = new Lexicon(bundle);
});

it('searches both languages, ranks exact and partial queries, and recognizes declined and conjugated forms', () => {
  expect(lexicon.words.length).toBeGreaterThan(12_000);
  expect(lexicon.search('КНИ́ГА')[0].word.spelling).toBe('книга');
  expect(lexicon.search('book').slice(0, 4).some(({ word }) => word.spelling === 'книга')).toBe(true);
  expect(lexicon.search('кни')[0].word.spelling).toMatch(/^кни/u);
  for (const form of ['книгу', 'книгами', 'книги']) {
    expect(lexicon.resolve(form).some(({ word, formLabel }) => word.spelling === 'книга' && formLabel)).toBe(true);
  }
  for (const form of ['работаю','работаешь','работали']) {
    expect(lexicon.search(form).some(({ word, formLabel }) => word.spelling === 'работать' && formLabel)).toBe(true);
  }
  expect(lexicon.search('кнгиа').some(({ word }) => word.spelling === 'книга')).toBe(true);
  expect(lexicon.search('род')[0].word.senses).toHaveLength(4);
  expect(lexicon.search('все').every(({ word }) => typeof word.spelling === 'string')).toBe(true);
});

it('saves a headword once, makes it due immediately, and restores progress after unsaving', () => {
  const word = lexicon.search('книгами').find(({ word }) => word.spelling === 'книга')!.word;
  const stamp = studyStamp(new Date('2026-12-13T10:00:00Z'), 'UTC');
  const saved = toggleDictionaryWord(emptyLibrary(), word, stamp);
  const entry = linkedEntry(saved, word)!;
  const config = { mode: 'production' as const, scope: 'due' as const, language: 'ru', collectionId: '', shuffle: false };
  expect(candidates(saved, config, stamp.day)[0]).toMatchObject({ spelling: 'книга', lexicalId: word.lexicalId });
  expect(saved.reviews.every(({ box }) => box === 1)).toBe(true);
  const archived = toggleDictionaryWord(saved, word, stamp);
  expect(candidates(archived, config, stamp.day)).toEqual([]);
  const restored = toggleDictionaryWord(archived, word, stamp);
  expect(restored.entries).toHaveLength(1);
  expect(restored.entries[0].id).toBe(entry.id);
  expect(restored.reviews).toBe(saved.reviews);
  expect(startSession(restored, config, stamp).session?.queue[0].entryId).toBe(entry.id);
});

it('enriches an unambiguous entry without replacing its translation or notes', () => {
  const entry = { ...emptyEntry('ru', ''), spelling: 'книга', meanings: ['my translation'], notes: 'keep me' };
  const existing = { ...emptyLibrary(), entries: [entry] };
  const updated = enrichStored(existing, lexicon);
  expect(updated.entries[0]).toMatchObject({ id: entry.id, meanings: entry.meanings, notes: entry.notes, gender: 'feminine' });
  expect(enrichStored(updated, lexicon)).toBe(updated);
});

it('ranks familiar inflected vocabulary, keeps meanings separate and makes a grammatical cloze', async () => {
  let data = emptyLibrary();
  for (const spelling of ['книга','читать','любить']) {
    data = toggleDictionaryWord(data, lexicon.exact(spelling)[0]);
  }
  const options = [
    { text: 'Это интересный вопрос.', translation: 'That is an interesting question.', sense: 'interesting' },
    { text: 'Я люблю́ чита́ть интере́сные кни́ги.', translation: 'I love reading interesting books.', sense: 'interesting' },
    { text: 'Они видят дом.', translation: 'They see a house.', sense: 'house' },
  ];
  expect(lemmasFor('кни́ги', lexicon)).toContain('книга');
  expect(lemmasFor('люблю́', lexicon)).toContain('любить');
  const ranked = rankExamples(options, 'интересный', ['interesting'], data, lexicon, true);
  expect(ranked[0]).toEqual(options[1]);
  expect(ranked).toHaveLength(2);
  expect(sentenceContext(lexicon.exact('интересный')[0], ranked[0], lexicon)).toMatchObject({ answers: ['интере́сные'] });
  const learned = restoreBackup(exportBackup(rememberExample(data, 'интересный', ranked[0])));
  expect(rankExamples(options, 'интересный', ['interesting'], learned, lexicon, true)[0]).toEqual(options[0]);
  const suggestions = await offlineExamples('род');
  expect(suggestions.some((example) => senseFit(example, ['gender (grammar)']) > 0)).toBe(true);
  expect(suggestions.find((example) => example.sense === 'genus') && senseFit(suggestions.find((example) => example.sense === 'genus')!, ['gender'])).toBe(-1);
});

it('maps foreground seconds to midnight, ignores background and idle time, and aggregates after restore', () => {
  const clock = new ActivityClock();
  const wall = Date.parse('2026-12-12T23:59:55Z');
  const moment = (seconds: number) => ({ mono: seconds * 1000, wall: wall + seconds * 1000, zone: 'UTC' });
  clock.start('dictionary', moment(0));
  const slices = clock.stop(moment(20));
  expect(slices).toEqual([
    { day: '2026-12-12', section: 'dictionary', seconds: 5 },
    { day: '2026-12-13', section: 'dictionary', seconds: 15 },
  ]);
  expect(clock.flush(moment(120))).toEqual([]);
  clock.start('practice', moment(120));
  const more = clock.flush(moment(300));
  expect(more).toEqual([{ day: '2026-12-13', section: 'practice', seconds: 120 }]);
  expect(clock.flush(moment(310))).toEqual([]);
  const data = [...slices, ...more].reduce((current, row) => addActivity(current, row.day, row.section, row.seconds), emptyLibrary());
  expect(activityStats(restoreBackup(exportBackup(data)), ...dateWindow('today', '2026-12-13'))).toMatchObject({ total: 135, dictionary: 15, practice: 120 });
});
