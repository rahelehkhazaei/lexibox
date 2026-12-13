import { reviewKey } from './model';
import type { Data, HistoryEvent } from './model';
import { spellingKey } from './vocabulary';

export function mergeBackup(local: Data, incoming: Data): Data {
  const languageCodes = new Set(local.settings.languages.map((item) => item.code));
  const languages = [...local.settings.languages, ...incoming.settings.languages.filter((item) => !languageCodes.has(item.code))];
  const collections = new Map(local.collections.map((item) => [item.id, item]));
  const collectionIds = new Map<string, string>();
  const collectionKey = (name: string, language: string) => JSON.stringify([language, name.trim().toLowerCase()]);
  const categoryKeys = new Map(local.collections.map((item) => [collectionKey(item.name, item.language), item.id]));
  for (const item of incoming.collections) {
    const key = collectionKey(item.name, item.language);
    const matching = categoryKeys.get(key);
    const id = matching ?? (collections.has(item.id) ? crypto.randomUUID() : item.id);
    collectionIds.set(item.id, id);
    if (!matching) {
      collections.set(id, { ...item, id });
      categoryKeys.set(key, id);
    }
  }

  const entries = new Map(local.entries.map((item) => [item.id, item]));
  const availableBySpelling = new Map<string, string[]>();
  for (const item of local.entries) {
    const key = spellingKey(item);
    const matching = availableBySpelling.get(key) ?? [];
    matching.push(item.id);
    availableBySpelling.set(key, matching);
  }
  const exact = new Set(incoming.entries.filter((item) => {
    const same = entries.get(item.id);
    return same && same.language === item.language && (spellingKey(same) === spellingKey(item) || same.createdAt === item.createdAt);
  }).map((item) => item.id));
  const claimed = new Set(exact);
  const entryIds = new Map<string, string>();
  for (const item of incoming.entries) {
    const matched = exact.has(item.id) ? item.id : availableBySpelling.get(spellingKey(item))?.find((id) => !claimed.has(id));
    const id = matched ?? (entries.has(item.id) ? crypto.randomUUID() : item.id);
    claimed.add(id);
    entryIds.set(item.id, id);
    const existing = entries.get(id);
    if (!existing || item.updatedAt > existing.updatedAt) {
      entries.set(id, { ...item, id, collectionId: collectionIds.get(item.collectionId) ?? '', createdAt: existing?.createdAt ?? item.createdAt });
    }
  }
  const history = new Map(local.history.map((event) => [event.id, event]));
  const eventIds = new Map<string, string>();
  const localOrphans = new Set(local.history.filter((event) => !entries.has(event.entryId)).map((event) => event.entryId));
  const entryFor = (id: string) => {
    const mapped = entryIds.get(id);
    if (mapped) return mapped;
    const orphan = entries.has(id) && !localOrphans.has(id) ? crypto.randomUUID() : id;
    entryIds.set(id, orphan);
    return orphan;
  };
  const canonical = (event: HistoryEvent) => JSON.stringify(event, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
  const equivalent = (left: HistoryEvent, right: HistoryEvent) => canonical(left) === canonical(right);

  for (const event of incoming.history) {
    if (event.kind !== 'attempt') continue;
    const updated = { ...event, entryId: entryFor(event.entryId) };
    const previous = history.get(updated.id);
    const id = previous && !equivalent(previous, updated) ? crypto.randomUUID() : updated.id;
    eventIds.set(event.id, id);
    if (!history.has(id)) history.set(id, { ...updated, id });
  }
  for (const event of incoming.history) {
    if (event.kind === 'attempt') continue;
    const updated = { ...event, entryId: entryFor(event.entryId), attemptId: eventIds.get(event.attemptId) ?? event.attemptId };
    const previous = history.get(updated.id);
    const id = previous && !equivalent(previous, updated) ? crypto.randomUUID() : updated.id;
    if (!history.has(id)) history.set(id, { ...updated, id });
  }

  const reviews = new Map(local.reviews.map((item) => [reviewKey(item.entryId, item.mode), item]));
  for (const item of incoming.reviews) {
    const entryId = entryFor(item.entryId);
    const key = reviewKey(entryId, item.mode);
    const previous = reviews.get(key);
    if (!previous || item.lastReviewed.at > previous.lastReviewed.at) reviews.set(key, { ...item, entryId });
  }
  const study = new Map(local.study.map((item) => [item.id, item]));
  for (const item of incoming.study) {
    if (item.seconds > (study.get(item.id)?.seconds ?? 0)) study.set(item.id, item);
  }
  const activity = new Map((local.activity ?? []).map((item) => [item.id, item]));
  for (const item of incoming.activity ?? []) {
    const current = activity.get(item.id);
    activity.set(item.id, current ? { ...current, seconds: Math.max(current.seconds, item.seconds), sessions: Math.max(current.sessions, item.sessions) } : item);
  }
  return {
    ...local, entries: [...entries.values()], collections: [...collections.values()], reviews: [...reviews.values()],
    history: [...history.values()], study: [...study.values()], ...(local.activity || incoming.activity ? { activity: [...activity.values()] } : {}),
    settings: { ...local.settings, languages, starterCleanupDone: true },
  };
}
