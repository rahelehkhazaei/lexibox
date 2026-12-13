import { normalize } from './answers';
import { emptyEntry, modes } from './model';
import type { Data, Entry } from './model';
import { studyStamp } from './dates';

export type Enrichment = Pick<Entry, 'spelling' | 'meanings' | 'source'> & Partial<Entry>;
export interface VocabularyProvider {
  name: string;
  supports(language: string): boolean;
  lookup(query: string, language: string): Promise<Enrichment[]>;
}

const source = { name: 'OpenRussian dictionary (adapted)', url: 'https://en.openrussian.org', license: 'CC BY-SA 4.0' };
type RawWord = Omit<Enrichment, 'source'> & { senses?: string[][] };
export type DictionaryWord = Enrichment & { lexicalId: string; senses: string[][] };
export type DictionaryMatch = { word: DictionaryWord; matchedForm?: string; formLabel?: string };
type IndexedWord = DictionaryWord & { head: string; relaxed: string; english: string[] };
type IndexedForm = { word: IndexedWord; form: string; label: string };
export const russianKey = (text: string) => normalize(text, true);

const editorial: RawWord[] = [{
  spelling: 'род', stressed: 'ро́д', partOfSpeech: 'noun', gender: 'masculine', grammar: 'Inanimate',
  meanings: ['kind', 'sort', 'family', 'lineage', 'gender', 'genus'],
  senses: [['kind', 'sort'], ['family', 'lineage'], ['gender (grammar)'], ['genus (biology)']],
}, {
  spelling: 'здравствуйте', stressed: 'здра́вствуйте', partOfSpeech: 'interjection', grammar: 'Polite or plural greeting',
  meanings: ['hello', 'good day'],
}, {
  spelling: 'до свидания', stressed: 'до свида́ния', partOfSpeech: 'expression', meanings: ['goodbye', 'see you later'],
}, {
  spelling: 'меня зовут', stressed: 'меня́ зову́т', partOfSpeech: 'expression', meanings: ['my name is'],
}, {
  spelling: 'как вас зовут', stressed: 'как вас зову́т', partOfSpeech: 'expression', meanings: ['what is your name'],
}];

let dictionary: Promise<Lexicon> | undefined;
export function dictionaryIndex() {
  dictionary ??= fetch(`${import.meta.env.BASE_URL}dictionary/openrussian.json`)
    .then(async (response) => {
      if (!response.ok) throw new Error('The offline dictionary could not be opened.');
      return new Lexicon(await response.json() as RawWord[]);
    }).catch((error: unknown) => { dictionary = undefined; throw error; });
  return dictionary;
}

function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (a[i] === b[i] && i < Math.min(a.length, b.length)) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}

export class Lexicon {
  readonly words: IndexedWord[] = [];
  private readonly heads = new Map<string, IndexedWord[]>();
  private readonly forms = new Map<string, IndexedForm[]>();

  constructor(raw: RawWord[], curated: RawWord[] = editorial) {
    const overrides = new Map(curated.map((word) => [russianKey(word.spelling), word]));
    const all = [...raw, ...curated.filter((word) => !raw.some((item) => russianKey(item.spelling) === russianKey(word.spelling)))];
    const ids = new Set<string>();
    for (const original of all) {
      const head = russianKey(original.spelling);
      const item = { ...original, ...overrides.get(head) };
      const lexicalId = `ru:${head}:${item.partOfSpeech ?? ''}`;
      if (ids.has(lexicalId)) continue;
      ids.add(lexicalId);
      const word: IndexedWord = {
        ...item, lexicalId, head, relaxed: normalize(item.spelling),
        source: original === overrides.get(head) ? { name: 'LexiBox editorial', url: '', license: '' } : source,
        senses: item.senses?.length ? item.senses : item.meanings.map((meaning) => [meaning]),
        english: item.meanings.map((meaning) => normalize(meaning)),
      };
      this.words.push(word);
      this.heads.set(head, [...this.heads.get(head) ?? [], word]);
      for (const line of item.inflections?.split('\n') ?? []) {
        const colon = line.indexOf(':');
        if (colon < 0) continue;
        const label = line.slice(0, colon);
        for (const variant of line.slice(colon + 1).split(/[,;/]/u)) {
          const form = russianKey(variant);
          if (!/^[а-яё-]+$/u.test(form) || form === head) continue;
          for (const key of new Set([form, form.replaceAll('ё', 'е')])) {
            const matches = this.forms.get(key) ?? [];
            if (!matches.some((match) => match.word === word)) {
              matches.push({ word, form, label });
              this.forms.set(key, matches);
            }
          }
        }
      }
    }
  }

  exact(spelling: string) { return this.heads.get(russianKey(spelling)) ?? []; }

  resolve(form: string): DictionaryMatch[] {
    const key = russianKey(form);
    const heads = this.heads.get(key) ?? [];
    const forms = this.forms.get(key) ?? [];
    return [...heads.map((word) => ({ word })), ...forms.filter(({ word }) => !heads.includes(word))
      .map(({ word, label, form: written }) => ({ word, formLabel: label, matchedForm: written }))];
  }

  search(raw: string, limit = 30): DictionaryMatch[] {
    const query = normalize(raw);
    if (!query) return [];
    const exact = russianKey(raw);
    const results: Array<DictionaryMatch & { score: number; index: number }> = [];
    const inflected = new Map((this.forms.get(exact) ?? this.forms.get(query) ?? []).map((item) => [item.word.lexicalId, item]));
    const cyrillic = /[а-яё]/iu.test(raw);
    this.words.forEach((word, index) => {
      const form = inflected.get(word.lexicalId);
      let score = word.head === exact ? 120 : word.relaxed === query ? 114 : form ? 108 : 0;
      if (!score && cyrillic) {
        score = word.relaxed.startsWith(query) ? 90 : query.length >= 2 && word.relaxed.includes(query) ? 64 : 0;
      }
      if (!score && !cyrillic) {
        for (const english of word.english) {
          score = Math.max(score, english === query ? 110 : english.startsWith(query) ? 85
            : english.split(' ').includes(query) ? 71 : query.length >= 2 && english.includes(query) ? 60 : 0);
        }
      }
      if (score) results.push({ word, score, index, matchedForm: form?.form, formLabel: form?.label });
    });
    if (query.length >= 4 && results.length < 8) {
      const seen = new Set(results.map(({ word }) => word.lexicalId));
      this.words.forEach((word, index) => {
        if (!seen.has(word.lexicalId) && (cyrillic ? oneEdit(query, word.relaxed) : word.english.some((english) => oneEdit(query, english)))) {
          results.push({ word, score: 40, index });
        }
      });
    }
    return results.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, limit);
  }
}

const openRussian: VocabularyProvider = {
  name: 'OpenRussian', supports: (language) => language.split('-')[0] === 'ru',
  async lookup(query) { return (await dictionaryIndex()).search(query, 12).map(({ word }) => word); },
};

export async function lookup(query: string, language: string, providers = [openRussian]) {
  const available = providers.filter((provider) => provider.supports(language));
  const results = await Promise.allSettled(available.map((provider) => provider.lookup(query, language)));
  return {
    matches: results.flatMap((result) => result.status === 'fulfilled' ? result.value : []).slice(0, 12),
    supported: available.length > 0, partial: results.some((result) => result.status === 'rejected'),
  };
}

export function enrich(entry: Entry, result: Enrichment, preserve = false): Entry {
  const next = { ...entry };
  const fields = ['stressed', 'phonetic', 'ipa', 'partOfSpeech', 'gender', 'grammar', 'inflections', 'aspect', 'partner'] as const;
  const lists = ['meanings', 'synonyms', 'alternatives', 'englishAlternatives', 'examples', 'contexts'] as const;
  for (const field of fields) if (result[field] && (!preserve || !next[field])) next[field] = result[field];
  for (const list of lists) if (result[list]?.length && (!preserve || !next[list].length)) Object.assign(next, { [list]: result[list] });
  return { ...next, spelling: preserve ? entry.spelling : result.spelling, source: preserve && entry.source.name ? entry.source : result.source };
}

export function linkedEntry(data: Data, word: DictionaryWord) {
  return data.entries.find((entry) => entry.lexicalId === word.lexicalId)
    ?? data.entries.find((entry) => !entry.lexicalId && entry.language === 'ru' && russianKey(entry.spelling) === russianKey(word.spelling)
      && (!entry.partOfSpeech || entry.partOfSpeech === word.partOfSpeech));
}

export function toggleDictionaryWord(data: Data, word: DictionaryWord, stamp = studyStamp()): Data {
  const existing = linkedEntry(data, word);
  if (existing) {
    const linked = { ...enrich(existing, word, true), lexicalId: word.lexicalId, archived: !existing.archived };
    return { ...data, entries: data.entries.map((entry) => entry.id === existing.id ? linked : entry) };
  }
  const base = { ...emptyEntry('ru', '', new Date(stamp.at)), lexicalId: word.lexicalId };
  const entry = enrich(base, word);
  const initial = modes.filter((mode) => mode !== 'context').map((mode) => ({
    entryId: entry.id, mode, box: 1, dueDay: stamp.day, lastPromotion: null, lapses: 0, lastReviewed: stamp,
  }));
  return {
    ...data, entries: [...data.entries, entry], reviews: [...data.reviews, ...initial],
    settings: data.settings.languages.some(({ code }) => code === 'ru') ? data.settings
      : { ...data.settings, languages: [...data.settings.languages, { code: 'ru', name: 'Russian' }] },
  };
}

export function enrichStored(data: Data, lexicon: Lexicon): Data {
  if (data.settings.dictionaryEnriched) return data;
  const counts = new Map<string, number>();
  const linked = new Set(data.entries.flatMap((entry) => entry.lexicalId ? [entry.lexicalId] : []));
  for (const entry of data.entries) if (entry.language === 'ru') {
    const key = russianKey(entry.spelling);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return { ...data, settings: { ...data.settings, dictionaryEnriched: true }, entries: data.entries.map((entry) => {
    if (entry.language !== 'ru' || entry.lexicalId || counts.get(russianKey(entry.spelling)) !== 1) return entry;
    const matches = lexicon.exact(entry.spelling).filter((word) => !entry.partOfSpeech || entry.partOfSpeech === word.partOfSpeech);
    if (matches.length !== 1 || linked.has(matches[0].lexicalId)) return entry;
    const word = matches[0];
    return { ...enrich(entry, word, true), lexicalId: word.lexicalId };
  }) };
}
