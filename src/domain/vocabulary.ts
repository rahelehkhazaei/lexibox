import { normalize } from './answers';
import { currentEntry, next } from './session';
import type { Data, Entry, Stamp } from './model';

export function spellingKey(entry: Pick<Entry, 'language' | 'spelling'>) {
  return JSON.stringify([entry.language, normalize(entry.spelling, true)]);
}

export function saveEntry(data: Data, entry: Entry, now = new Date()): Data {
  const clean = { ...entry, spelling: entry.spelling.trim(), updatedAt: now.toISOString() };
  if (!normalize(clean.spelling)) throw new Error('Enter a word or phrase.');
  if (clean.collectionId && !data.collections.some(({ id, language }) => id === clean.collectionId && language === clean.language)) {
    throw new Error('Choose a collection in the entry’s language.');
  }
  if (!data.settings.languages.some(({ code }) => code === clean.language)) throw new Error('Choose a supported language.');
  if (data.entries.some((other) => other.id !== clean.id && spellingKey(other) === spellingKey(clean))) {
    throw new Error('This spelling already exists in this language.');
  }
  const former = data.entries.find(({ id }) => id === clean.id);
  if (former && former.language !== clean.language) throw new Error('Create a separate entry to change the language.');
  const entries = former ? data.entries.map((item) => item === former ? { ...clean, createdAt: former.createdAt } : item) : [...data.entries, clean];
  return { ...data, entries };
}

export function deleteEntry(data: Data, id: string, stamp: Stamp): Data {
  const active = currentEntry(data)?.id === id && data.session?.attempt ? next(data, stamp) : data;
  let session = active.session;
  if (session) {
    const queue = session.queue.filter((item) => item.entryId !== id);
    const cursor = session.queue.slice(0, session.cursor).filter((item) => item.entryId !== id).length;
    const first = { ...session.first };
    delete first[id];
    session = {
      ...session, queue, cursor, first,
      input: currentEntry(active)?.id === id ? '' : session.input,
      status: cursor >= queue.length ? 'complete' : session.status,
    };
  }
  return { ...active, entries: active.entries.filter((item) => item.id !== id), reviews: active.reviews.filter((item) => item.entryId !== id), session };
}
