import { studyStamp } from './dates';
import { defaultSettings } from './model';
import type { Data, Entry, Mode } from './model';
import { currentEntry } from './session';
import { deleteEntries } from './vocabulary';

export function emptyLibrary(): Data {
  return { entries: [], collections: [], reviews: [], history: [], study: [], settings: defaultSettings(), session: null };
}

// Fingerprints from the v0.1 starter library, in original ID order. A hash
// match protects edits even when an old device recorded the same timestamp.
const legacyStarter = [
  '88bc634efbdbdb5d5c24029196b23a278a2d9cc55eda9498c694edeecf9c7554',
  'ae8f07b64465628a6ab4bcdf7c1fd4bdd1f354edaa572c0d8e52e8657096d987',
  '24431ddf2ff7364795030da7c24eea50cd73435cb9c08a3dcc4d782b6ddb7e37',
  '9deae7057b70fc7c9acebd69c658523fa7095e0ea31cac732b4436175910e5b0',
  'eb0687be84ba2b8cf429b8b40951d01436d188f4fd5f1c888f10153f466a7a5a',
  '837985bb6a8e8e831354bfb6059d7aaa3094d38a8c2da131333c59c8ac4e3c7d',
  '81d13aa0d9e9c4322a1410d77fb63ccb69ae6bda422229cbe28aaea359912aff',
  '30da50f138f41258270701c3c278ecc6a0a83de2bcd21300534d701095f4cd6b',
  'c91c3e17520a87ae516465fb5080f976ae2e91bb28e9ee816a178fe536e96e1e',
  'fe397254664a518af9d1dd95523cf747731c521f4d2679daafe0c1c8fef3eb43',
  '3ebe75c6712160bd2687a8375c3c268a7f53219cfa7aa952bc90b5a3c4712129',
  'a8aa141fde4e13f763773162dadf578d4c6c9cd0a8ae3345f38c6138b8b64ae3',
  '9922f6d1ef8cd07ee79966b12b037c3548c9b339ffd82914fc51c35e0435520d',
  'cd5fbddeae62a08367ce4b7e2042f0877aa4a8c916a51713fbcf38d288c060a8',
];
const fingerprintFields = [
  'id', 'language', 'spelling', 'stressed', 'meanings', 'synonyms', 'alternatives', 'englishAlternatives',
  'phonetic', 'ipa', 'partOfSpeech', 'gender', 'grammar', 'inflections', 'aspect', 'partner',
  'examples', 'contexts', 'source', 'tags', 'notes', 'difficulty', 'collectionId',
] as const satisfies readonly (keyof Entry)[];

async function fingerprint(entry: Entry) {
  const values = JSON.stringify(fingerprintFields.map((field) => entry[field]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(values)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function migrateStarterLibrary(data: Data): Promise<Data> {
  if (data.settings.starterCleanupDone) return data;
  const protectedIds = new Set([...data.history, ...data.reviews].map((item) => item.entryId));
  const current = currentEntry(data);
  if (current && (data.session?.input || data.session?.attempt || data.session?.hintUsed)) protectedIds.add(current.id);
  const candidates = data.entries.filter((entry) => /^starter-ru-(?:[1-9]|1[0-4])$/u.test(entry.id)
    && entry.createdAt === entry.updatedAt && !protectedIds.has(entry.id));
  const unmodified = new Set((await Promise.all(candidates.map(async (entry) => {
    const index = Number(entry.id.slice('starter-ru-'.length)) - 1;
    return await fingerprint(entry) === legacyStarter[index] ? entry.id : '';
  }))).filter(Boolean));
  const cleaned = unmodified.size ? deleteEntries(data, unmodified, studyStamp()) : data;
  const keepCategory = cleaned.entries.some((entry) => entry.collectionId === 'starter-ru');
  return {
    ...cleaned,
    collections: keepCategory ? cleaned.collections : cleaned.collections.filter((item) =>
      item.id !== 'starter-ru' || item.language !== 'ru' || item.name !== 'Russian Starter'),
    settings: { ...cleaned.settings, starterCleanupDone: true },
  };
}

export const boxFilters = ['unassessed', '1', '2', '3', '4', '5'] as const;
export type BoxFilter = '' | typeof boxFilters[number];
export type BoxMode = Mode | 'any';

export function matchBox(data: Data, filter: BoxFilter, mode: BoxMode): Set<string> | undefined {
  if (!filter) return;
  const states = data.reviews.filter((state) => mode === 'any' || state.mode === mode);
  if (filter === 'unassessed') {
    const assessed = new Set(states.map((state) => state.entryId));
    return new Set(data.entries.filter((entry) => !assessed.has(entry.id)).map((entry) => entry.id));
  }
  return new Set(states.filter((state) => state.box === Number(filter)).map((state) => state.entryId));
}
