import { describe, expect, it } from 'vitest';
import { evaluate, normalize } from '../src/domain/answers';
import { addDays, daysBetween, localDay, promotionDayPassed, studyStamp } from '../src/domain/dates';
import { intervals, schedule } from '../src/domain/leitner';
import type { AttemptEvent, Data, Mode, ReviewState, SessionConfig } from '../src/domain/model';
import { candidates, closeSession, contextPosition, correctRejection, currentEntry, next, promptFor, startSession, submit } from '../src/domain/session';
import { initialData } from '../src/domain/starter';
import { addStudyTime, allowance } from '../src/domain/study';
import { exportBackup, restoreBackup } from '../src/domain/transfer';

const stamp = studyStamp(new Date('2026-03-07T17:00:00Z'), 'America/New_York');
const fresh = () => initialData(new Date(stamp.at));
const base: SessionConfig = { mode: 'production', language: 'ru', scope: 'all', collectionId: '', shuffle: false };

describe('answer evaluation', () => {
  const entry = {
    ...fresh().entries[0], synonyms: ['hey'], alternatives: ['салют'], englishAlternatives: ['hi there'],
  };
  it('normalizes casing, spacing, punctuation, and decomposed stress', () => {
    expect(normalize('  КА́К,   ДЕЛА? ')).toBe('как дела');
    expect(normalize('  “What’s your name?”  ')).toBe("what's your name");
    expect(normalize('ЁЛКА', true)).toBe('ёлка');
    expect(normalize('ЁЛКА')).toBe('елка');
    expect(normalize('СЧА́СТЬЕ')).toBe('счастье');
  });
  it('distinguishes synonyms, natural alternatives, and exact recall', () => {
    expect(evaluate(entry, 'recognition', 'HE LLO', { strictYo: false }).correct).toBe(false);
    expect(evaluate(entry, 'recognition', 'Hello!', { strictYo: false }).verdict).toBe('exact');
    expect(evaluate(entry, 'recognition', 'hey', { strictYo: false }).verdict).toBe('synonym');
    expect(evaluate(entry, 'production', 'Салют!', { strictYo: false }).verdict).toBe('alternative');
    expect(evaluate(entry, 'recognition', 'hi there', { strictYo: false }).verdict).toBe('alternative');
  });
  it('flags spelling and likely grammatical endings without counting them correct', () => {
    const water = fresh().entries.find((item) => item.spelling === 'вода')!;
    expect(evaluate(water, 'production', 'воду', { strictYo: false })).toMatchObject({ correct: false, verdict: 'grammar' });
    expect(evaluate(water, 'production', 'овда', { strictYo: false })).toMatchObject({ correct: false, verdict: 'spelling' });
    expect(evaluate(water, 'production', 'сок', { strictYo: false }).verdict).toBe('incorrect');
    expect(evaluate(water, 'production', '', { strictYo: false }).verdict).toBe('forgotten');
  });
  it('enforces е/ё when enabled and accepts the configurable relaxed spelling', () => {
    const entry = fresh().entries.at(-1)!;
    expect(evaluate(entry, 'spelling', 'вы живете', { strictYo: true })).toMatchObject({ verdict: 'spelling', correct: false });
    expect(evaluate(entry, 'spelling', 'вы живете', { strictYo: false }).correct).toBe(true);
  });
});

describe('six training modes', () => {
  const scenarios: Array<[Mode, string, string, boolean]> = [
    ['production', 'hi', 'привет', false],
    ['recognition', 'привет', 'hello', false],
    ['spelling', 'Listen carefully', 'привет', true],
    ['listening', 'Listen carefully', 'hello', true],
    ['context', 'Greet a friend casually: «___, Анна!»', 'привет', false],
    ['flashcard', 'привет', 'hello', false],
  ];

  it.each(scenarios)('%s creates its prompt, evaluates its answer, and records separate evidence', (mode, prompt, answer, audio) => {
    const started = startSession(fresh(), { ...base, mode }, stamp);
    const entry = currentEntry(started)!;
    const rendered = promptFor(entry, mode, 'Russian');
    expect(rendered).toMatchObject({ prompt, audio });
    if (audio) expect(JSON.stringify(rendered)).not.toMatch(/привет|hello/);
    const completed = next(submit(started, answer, stamp), stamp);
    expect(completed.reviews[0]).toMatchObject({ entryId: entry.id, mode, box: 2 });
    expect(completed.history).toHaveLength(2);
  });

  it('rotates multiple context prompts and keeps a missed prompt for its retry', () => {
    const data = fresh();
    data.entries[0].contexts.push({ prompt: 'Say hi to Sasha', answers: ['привет'] });
    let session = startSession(data, { ...base, mode: 'context' }, stamp);
    session = next(submit(session, 'bye', stamp), stamp);
    session = next(submit(session, 'спасибо', stamp), stamp);
    session = next(submit(session, 'сок', stamp), stamp);
    expect(currentEntry(session)?.spelling).toBe('привет');
    expect(contextPosition(session, currentEntry(session)!)).toBe(0);
    const second = startSession({ ...data, history: session.history }, { ...base, mode: 'context' }, stamp);
    expect(contextPosition(second, currentEntry(second)!)).toBe(1);
  });

  it('puts a miss behind intervening questions and prevents assisted retries from advancing', () => {
    let data = startSession(fresh(), base, stamp);
    data = next(submit(data, 'wrong', stamp), stamp);
    expect(data.session!.queue[3]).toMatchObject({ entryId: 'starter-ru-1', retry: true });
    data = next(submit(data, 'спасибо', stamp), stamp);
    data = next(submit(data, 'сок', stamp), stamp);
    data = next(submit(data, 'привет', stamp), stamp);
    expect(data.reviews.find((item) => item.entryId === 'starter-ru-1')?.box).toBe(1);
    expect(data.history.filter((event) => event.kind === 'attempt').at(-1)).toMatchObject({ first: false, assisted: true });
  });

  it('restores a pending attempt and rates it once after an interrupted session', () => {
    let data = submit(startSession(fresh(), base, stamp), 'привет', stamp);
    data = { ...data, session: { ...data.session!, status: 'paused', grade: 'easy' } };
    data = restoreBackup(exportBackup(data));
    expect(data.session?.attempt?.answer).toBe('привет');
    expect(data.session?.status).toBe('paused');
    data = next(data, stamp);
    expect(next(data, stamp)).toBe(data);
    expect(data.history.filter((event) => event.kind === 'review')).toHaveLength(1);
    expect(data.reviews[0].box).toBe(2);
  });

  it('records a correction without rewriting the attempt or granting mastery', () => {
    const data = submit(startSession(fresh(), base, stamp), 'здорово', stamp);
    const corrected = correctRejection(data, stamp, true);
    expect(corrected.history[0]).toBe(data.history[0]);
    expect(corrected.history[1]).toMatchObject({ kind: 'correction', acceptedForFuture: true });
    expect(corrected.entries[0].alternatives).toContain('здорово');
    expect(next(corrected, stamp).reviews[0].box).toBe(1);
    expect(closeSession(corrected, stamp).history).toHaveLength(3);
  });
});

describe('adaptive dates and Leitner', () => {
  function recalled(overrides: Partial<AttemptEvent> = {}): AttemptEvent {
    return {
      id: 'attempt', entryId: 'word', mode: 'production', kind: 'attempt', sessionId: 'session', stamp, answer: 'слово',
      evaluation: { verdict: 'exact', correct: true, explanation: 'Correct.' }, first: true, assisted: false, ...overrides,
    };
  }
  it('advances one box with Good or Easy and uses all five intervals', () => {
    expect(intervals).toEqual([1, 2, 4, 7, 14]);
    const hard = schedule(undefined, recalled(), 'hard', stamp).state;
    expect(hard).toMatchObject({ box: 1, dueDay: '2026-03-08' });
    let previous: ReviewState | undefined;
    for (let box = 2; box <= 5; box++) {
      const now = previous ? studyStamp(new Date(previous.dueDay + 'T17:00:00Z'), stamp.zone) : stamp;
      const result = schedule(previous, recalled({ stamp: now }), box % 2 ? 'easy' : 'good', now);
      expect(result.state).toMatchObject({ box, dueDay: addDays(now.day, intervals[box - 1]) });
      previous = result.state;
    }
  });

  it('retains the box on Hard and returns to Box 1 for wrong answers and Again', () => {
    const previous = { ...schedule(undefined, recalled(), 'again', stamp).state, box: 4, dueDay: stamp.day };
    expect(schedule(previous, recalled(), 'hard', stamp).state).toMatchObject({ box: 4, dueDay: '2026-03-10' });
    expect(schedule(previous, recalled(), 'again', stamp).state).toMatchObject({ box: 1, dueDay: '2026-03-08' });
    const wrong = recalled({ evaluation: { verdict: 'incorrect', correct: false, explanation: 'Wrong' } });
    expect(schedule(previous, wrong, 'easy', stamp)).toMatchObject({ state: { box: 1 }, event: { grade: 'again' } });
  });

  it('blocks early, assisted, and restarted same-day recall', () => {
    const one = schedule(undefined, recalled(), 'good', stamp).state;
    expect(schedule(one, recalled(), 'easy', stamp).state.dueDay).toBe(one.dueDay);
    expect(schedule({ ...one, dueDay: stamp.day }, recalled(), 'easy', stamp).state.box).toBe(2);
    expect(schedule(undefined, recalled({ assisted: true }), 'good', stamp).state.box).toBe(1);
    const singleton = fresh();
    singleton.entries = singleton.entries.slice(0, 1);
    let data = next(submit(startSession(singleton, base, stamp), 'привет', stamp), stamp);
    data = restoreBackup(exportBackup(data));
    const retry = next(submit(startSession(data, base, stamp), 'привет', stamp), stamp);
    expect(retry.history.at(-1)).toMatchObject({ entryId: 'starter-ru-1', advanced: false });
    expect(retry.reviews[0]).toMatchObject({ box: 2, dueDay: '2026-03-09' });
  });

  it('prioritizes overdue, previously forgotten entries and filters scope', () => {
    const data = fresh();
    data.reviews = [
      { ...schedule(undefined, recalled(), 'again', stamp).state, entryId: data.entries[4].id, dueDay: '2026-02-25' },
      { ...schedule(undefined, recalled(), 'again', stamp).state, entryId: data.entries[1].id, dueDay: '2026-03-09' },
    ];
    expect(candidates(data, { ...base, scope: 'due' }, stamp.day)[0].spelling).toBe('дом');
    expect(candidates(data, { ...base, scope: 'difficult' }, stamp.day)).toHaveLength(2);
    expect(candidates(data, { ...base, scope: 'collection', collectionId: 'missing' }, stamp.day)).toHaveLength(0);
  });

  it('uses date-only increments across DST and rejects same-day timezone hops or clock rewinds', () => {
    const now = new Date('2026-03-08T04:30:00Z');
    expect(localDay(now, 'America/New_York')).toBe('2026-03-07');
    expect(localDay(now, 'Europe/Berlin')).toBe('2026-03-08');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-03-07', '2026-03-10')).toBe(3);
    const yesterday = studyStamp(new Date('2026-03-08T03:30:00Z'), 'America/New_York');
    expect(promotionDayPassed(yesterday, studyStamp(now, 'Europe/Berlin'))).toBe(false);
    expect(promotionDayPassed(yesterday, studyStamp(new Date('2026-03-09T17:00:00Z'), 'Europe/Berlin'))).toBe(true);
    expect(promotionDayPassed(yesterday, stamp)).toBe(false);
  });

  it('respects the Russian allowance and the overall daily limit', () => {
    const empty = fresh();
    expect(allowance(empty, stamp.day, 'ru').remaining).toBe(480);
    const data: Data = { ...empty, settings: { ...empty.settings, allowances: { ru: 8, de: 45 } } };
    const used = addStudyTime(data, stamp, 'de', 44 * 60);
    const capped = addStudyTime(used, stamp, 'ru', 120);
    expect(allowance(capped, stamp.day, 'ru')).toMatchObject({ used: 60, target: 480, remaining: 0 });
    expect(allowance(capped, addDays(stamp.day, 1), 'ru').remaining).toBe(480);
  });
});
