import { addActivity } from './study';
import { acceptedAnswers, evaluate, isTargetAnswer, normalize } from './answers';
import { isDue, priority, schedule } from './leitner';
import type { AttemptEvent, Data, Entry, Mode, Session, SessionConfig, Stamp } from './model';
import { reviewKey } from './model';

export function compatible(entry: Entry, mode: Mode): boolean {
  if (mode === 'context') return Boolean(entry.contexts[0]?.prompt && entry.contexts[0].answers.length);
  if (mode === 'spelling') return Boolean(entry.spelling);
  return Boolean(entry.spelling && entry.meanings.length);
}

export function promptFor(entry: Entry, mode: Mode, language: string, contextIndex = 0) {
  if (mode === 'context') return { prompt: entry.contexts[contextIndex]?.prompt ?? entry.contexts[0]?.prompt ?? "Context unavailable", instruction: 'Complete the prompt', audio: false };
  if (mode === 'listening' || mode === 'spelling') {
    return { prompt: 'Listen carefully', instruction: mode === 'listening' ? 'Type the English meaning' : `Type what you hear in ${language}`, audio: true };
  }
  if (mode === 'production') return { prompt: entry.meanings[0], instruction: `Translate into ${language}`, audio: false };
  return { prompt: entry.spelling, instruction: mode === 'flashcard' ? 'Recall the meaning from memory' : 'Translate into English', audio: false };
}

export function candidates(data: Data, config: SessionConfig, today: string, random = Math.random): Entry[] {
  const reviews = new Map(data.reviews.map((review) => [reviewKey(review.entryId, review.mode), review]));
  const state = (entry: Entry) => reviews.get(reviewKey(entry.id, config.mode));
  return data.entries.filter((entry) => {
    if (entry.archived || entry.language !== config.language || !compatible(entry, config.mode)) return false;
    if (config.scope === 'collection') return Boolean(config.collectionId) && entry.collectionId === config.collectionId;
    if (config.scope === 'due') return isDue(state(entry), today);
    if (config.scope === 'difficult') return entry.difficulty === 'advanced' || (state(entry)?.lapses ?? 0) > 0;
    return true;
  }).map((entry) => ({ entry, order: config.shuffle ? random() : 0 }))
    .sort((a, b) => {
      if (config.shuffle && (config.scope === 'all' || config.scope === 'collection')) return a.order - b.order;
      return priority(state(b.entry), today) - priority(state(a.entry), today) || a.order - b.order;
    }).map(({ entry }) => entry);
}

export function startSession(data: Data, config: SessionConfig, stamp: Stamp): Data {
  const entries = candidates(data, config, stamp.day);
  if (!entries.length) return data;
  return {
    ...addActivity(data, stamp.day, 'practice', 0, 1),
    session: {
      id: crypto.randomUUID(), config, queue: entries.map(({ id }) => ({ entryId: id, retry: false })),
      cursor: 0, attempt: null, input: '', grade: 'good', first: {}, status: 'active', startedAt: stamp.at,
    },
  };
}

export function currentEntry(data: Data): Entry | undefined {
  const session = data.session;
  return data.entries.find(({ id }) => id === session?.queue[session.cursor]?.entryId);
}

export function contextPosition(data: Data, entry: Entry): number {
  if (data.session?.config.mode !== 'context' || !entry.contexts.length) return 0;
  if (data.session.attempt) return (data.session.attempt.contextIndex ?? 0) % entry.contexts.length;
  const previous = data.history.filter((event) => event.kind === 'attempt')
    .filter((event) => event.mode === 'context' && event.entryId === entry.id);
  const retrying = data.session.queue[data.session.cursor]?.retry;
  const recent = retrying ? [...previous].reverse().find((event) => event.sessionId === data.session?.id) : undefined;
  return (recent ? recent.contextIndex ?? 0 : previous.length) % entry.contexts.length;
}

export function submit(data: Data, answer: string, stamp: Stamp, forgotten = false): Data {
  const session = data.session;
  const entry = currentEntry(data);
  if (!session || session.attempt || session.status !== 'active' || !entry) return data;
  const index = contextPosition(data, entry);
  const evaluation = evaluate(entry, session.config.mode, answer, data.settings, forgotten, index);
  const first = !Object.hasOwn(session.first, entry.id);
  const event: AttemptEvent = {
    id: crypto.randomUUID(), kind: 'attempt', sessionId: session.id, entryId: entry.id,
    mode: session.config.mode, stamp, answer: forgotten ? '' : answer.trim(),
    evaluation, first, assisted: !first || forgotten || Boolean(session.hintUsed),
    ...(session.config.mode === 'context' ? { contextIndex: index } : {}),
  };
  return {
    ...data, history: [...data.history, event],
    session: {
      ...session, attempt: event, input: '',
      grade: evaluation.correct ? 'good' : 'again',
      first: first ? { ...session.first, [entry.id]: evaluation.correct } : session.first,
    },
  };
}

function withRetry(session: Session, attempt: AttemptEvent): Session['queue'] {
  const queue = [...session.queue];
  const at = session.cursor;
  if (queue[at].retry || queue.some((item) => item.entryId === attempt.entryId && item.retry)) return queue;
  if (!queue[at + 1]) {
    const intervening = queue.slice(0, at).reverse().find((item) => item.entryId !== attempt.entryId);
    if (!intervening) return queue;
    queue.push({ ...intervening, retry: true });
  }
  queue.splice(Math.min(at + 3, queue.length), 0, { entryId: attempt.entryId, retry: true });
  return queue;
}

export function next(data: Data, stamp: Stamp): Data {
  const session = data.session;
  const attempt = session?.attempt;
  if (!session || !attempt) return data;
  const previous = data.reviews.find((state) => state.entryId === attempt.entryId && state.mode === attempt.mode);
  const { state, event } = schedule(previous, attempt, session.grade, stamp);
  const reviews = [...data.reviews.filter((item) => item !== previous), state];
  const queue = event.grade === 'again' ? withRetry(session, attempt) : session.queue;
  const cursor = session.cursor + 1;
  return {
    ...data, reviews, history: [...data.history, event],
    session: { ...session, queue, cursor, attempt: null, input: '', hintUsed: false, grade: 'good', status: cursor < queue.length ? 'active' : 'complete' },
  };
}

export function closeSession(data: Data, stamp: Stamp): Data {
  return { ...next(data, stamp), session: null };
}

export function correctRejection(data: Data, stamp: Stamp, accept: boolean): Data {
  const attempt = data.session?.attempt;
  const entry = currentEntry(data);
  if (!attempt || !entry || attempt.evaluation.correct || !normalize(attempt.answer)
    || data.history.some((event) => event.kind === 'correction' && event.attemptId === attempt.id)) return data;
  let updated = entry;
  if (accept) {
    if (attempt.mode === 'context') {
      updated = { ...entry, contexts: entry.contexts.map((context, i) => i !== (attempt.contextIndex ?? 0) ? context : { ...context, answers: [...context.answers, attempt.answer] }) };
    } else if (isTargetAnswer(attempt.mode)) {
      updated = { ...entry, alternatives: [...entry.alternatives, attempt.answer] };
    } else {
      updated = { ...entry, synonyms: [...entry.synonyms, attempt.answer] };
    }
    updated = { ...updated, updatedAt: stamp.at };
  }
  return {
    ...data, entries: data.entries.map((item) => item.id === entry.id ? updated : item),
    history: [...data.history, {
      id: crypto.randomUUID(), kind: 'correction', attemptId: attempt.id, entryId: entry.id,
      mode: attempt.mode, stamp, answer: attempt.answer, acceptedForFuture: accept,
    }],
  };
}

export function expected(entry: Entry, mode: Mode, contextIndex = 0): string[] {
  return acceptedAnswers(entry, mode, contextIndex).exact.filter(Boolean);
}
