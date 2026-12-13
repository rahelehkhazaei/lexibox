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

const sources = {
  ru: { name: 'OpenRussian dictionary (adapted)', url: 'https://en.openrussian.org', license: 'CC BY-SA 4.0' },
  de: { name: 'FreeDict German–English Ding dictionary (adapted)', url: 'https://freedict.org/dictionaries/', license: 'GPL-3.0 and AGPL-3.0' },
};
export type DictionaryLanguage = keyof typeof sources;
export function dictionaryLanguage(language: string): DictionaryLanguage | undefined {
  const base = language.split('-')[0];
  return base === 'ru' || base === 'de' ? base : undefined;
}

type RawWord = Omit<Enrichment, 'source'> & { senses?: string[][] };
export type DictionaryWord = Enrichment & { language: DictionaryLanguage; lexicalId: string; senses: string[][] };
export type DictionaryMatch = { word: DictionaryWord; matchedForm?: string; formLabel?: string };
type IndexedWord = DictionaryWord & { head: string; relaxed: string; english: string[] };
type IndexedForm = { word: IndexedWord; form: string; label: string };
export const russianKey = (text: string) => normalize(text, true);
const germanKey = (text: string) => normalize(text).replace(/^(?:der|die|das) /u, '');
const relaxedGerman = (key: string) => key.replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss');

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
const germanGreetings: RawWord[] = [
  { spelling: 'Guten Morgen', partOfSpeech: 'expression', meanings: ['good morning'] },
  { spelling: 'Guten Tag', partOfSpeech: 'expression', meanings: ['good day', 'hello'] },
  { spelling: 'Auf Wiedersehen', partOfSpeech: 'expression', meanings: ['goodbye', 'see you again'] },
];

async function dictionaryAsset<T>(name: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}dictionary/${name}.json`);
  if (!response.ok) throw new Error('The offline dictionary could not be opened.');
  return await response.json() as T;
}

const dictionaries = new Map<DictionaryLanguage, Promise<Lexicon>>();
export function dictionaryIndex(language: DictionaryLanguage = 'ru'): Promise<Lexicon> {
  const current = dictionaries.get(language);
  if (current) return current;
  const load = language === 'ru'
    ? dictionaryAsset<RawWord[]>('openrussian').then((rows) => new Lexicon(rows))
    : Promise.all([dictionaryAsset<RawWord[]>('german'), dictionaryAsset<[string, string, string][]>('german-forms'),
      dictionaryAsset<Record<string, string>>('german-ipa')]).then(([rows, forms, ipa]) => {
      const byHead = new Map(forms.map(([head, pos, inflections]) => [JSON.stringify([head, pos]), inflections]));
      return new Lexicon(rows.map((row) => ({ ...row, ipa: ipa[row.spelling],
        inflections: byHead.get(JSON.stringify([row.spelling, row.partOfSpeech])) })), germanGreetings, 'de');
    });
  const index = load.catch((error: unknown) => { dictionaries.delete(language); throw error; });
  dictionaries.set(language, index);
  return index;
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
  private readonly relaxedHeads = new Map<string, IndexedWord[]>();
  private readonly forms = new Map<string, IndexedForm[]>();

  constructor(raw: RawWord[], curated: RawWord[] = editorial, readonly language: DictionaryLanguage = 'ru') {
    const overrides = new Map(curated.map((word) => [this.key(word.spelling), word]));
    const heads = new Set(raw.map((word) => this.key(word.spelling)));
    const all = [...raw, ...curated.filter((word) => !heads.has(this.key(word.spelling)))];
    const ids = new Set<string>();
    for (const original of all) {
      const head = this.key(original.spelling);
      const item = { ...original, ...overrides.get(head) };
      const lexicalId = `${language}:${language === 'de' ? item.spelling : head}:${item.partOfSpeech ?? ''}`;
      if (ids.has(lexicalId)) continue;
      ids.add(lexicalId);
      const word: IndexedWord = {
        ...item, language, lexicalId, head, relaxed: this.relaxed(head),
        source: original === overrides.get(head) ? { name: 'LexiBox editorial', url: '', license: '' } : sources[language],
        senses: item.senses?.length ? item.senses : item.meanings.map((meaning) => [meaning]),
        english: item.meanings.map((meaning) => normalize(meaning)),
      };
      this.words.push(word);
      this.heads.set(head, [...this.heads.get(head) ?? [], word]);
      this.relaxedHeads.set(word.relaxed, [...this.relaxedHeads.get(word.relaxed) ?? [], word]);
      for (const line of item.inflections?.split('\n') ?? []) {
        const colon = line.indexOf(':');
        if (colon < 0) continue;
        const label = line.slice(0, colon);
        for (const variant of line.slice(colon + 1).split(/[,;/]/u)) {
          const form = variant.trim();
          const exact = this.key(form);
          if (!/^[\p{L}-]+$/u.test(exact) || exact === head) continue;
          for (const key of new Set([exact, this.relaxed(exact)])) {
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

  key(spelling: string) { return this.language === 'de' ? germanKey(spelling) : russianKey(spelling); }
  private relaxed(key: string) { return this.language === 'de' ? relaxedGerman(key) : key.replaceAll('ё', 'е'); }
  exact(spelling: string) { return this.heads.get(this.key(spelling)) ?? []; }

  resolve(form: string): DictionaryMatch[] {
    const key = this.key(form);
    const heads = this.heads.get(key) ?? this.relaxedHeads.get(this.relaxed(key)) ?? [];
    const forms = this.forms.get(key) ?? this.forms.get(this.relaxed(key)) ?? [];
    const matches = heads.map((word) => ({ word }));
    const inflected = forms.filter(({ word }) => !heads.includes(word))
      .map(({ word, label, form: written }) => ({ word, formLabel: label, matchedForm: written }));
    return this.language === 'de' && heads.every((word) => !word.partOfSpeech)
      ? [...inflected, ...matches] : [...matches, ...inflected];
  }

  search(raw: string, limit = 30): DictionaryMatch[] {
    const exact = this.key(raw);
    const query = this.relaxed(exact);
    if (!query) return [];
    const englishQuery = normalize(raw);
    const results: Array<DictionaryMatch & { score: number; index: number }> = [];
    const inflected = new Map((this.forms.get(exact) ?? this.forms.get(query) ?? []).map((item) => [item.word.lexicalId, item]));
    const cyrillic = /[а-яё]/iu.test(raw);
    this.words.forEach((word, index) => {
      const form = inflected.get(word.lexicalId);
      const bareForm = this.language === 'de' && !word.partOfSpeech && inflected.size > 0;
      const articleVariant = this.language === 'de' && normalize(word.spelling) !== word.head;
      const headScore = bareForm ? 100 : articleVariant ? 111 : this.language === 'de' && raw.trim() === word.spelling ? 124 : 120;
      let score = word.head === exact ? headScore : word.relaxed === query ? (bareForm ? 100 : 114) : form ? 108 : 0;
      if (!score && (cyrillic || this.language === 'de')) {
        score = word.relaxed.startsWith(query) ? 90 : query.length >= 2 && word.relaxed.includes(query) ? 64 : 0;
      }
      if (!cyrillic && score < 110) {
        for (const english of word.english) {
          score = Math.max(score, english === englishQuery ? 110 : english.startsWith(englishQuery) ? 85
            : english.split(' ').includes(englishQuery) ? 71 : englishQuery.length >= 2 && english.includes(englishQuery) ? 60 : 0);
        }
      }
      if (score) results.push({ word, score, index, matchedForm: form?.form, formLabel: form?.label });
    });
    if (query.length >= 4 && results.length < 8) {
      const seen = new Set(results.map(({ word }) => word.lexicalId));
      this.words.forEach((word, index) => {
        if (!seen.has(word.lexicalId) && (((cyrillic || this.language === 'de') && oneEdit(query, word.relaxed))
          || (!cyrillic && word.english.some((english) => oneEdit(englishQuery, english))))) {
          results.push({ word, score: 40, index });
        }
      });
    }
    return results.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, limit);
  }
}

const bundled: VocabularyProvider = {
  name: 'Offline dictionaries', supports: (language) => Boolean(dictionaryLanguage(language)),
  async lookup(query, language) { return (await dictionaryIndex(dictionaryLanguage(language))).search(query, 12).map(({ word }) => word); },
};

export async function lookup(query: string, language: string, providers = [bundled]) {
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

function studyLanguage(data: Data, word: DictionaryWord) {
  return dictionaryLanguage(data.settings.language) === word.language ? data.settings.language : word.language;
}

export function linkedEntry(data: Data, word: DictionaryWord) {
  const language = studyLanguage(data, word);
  return data.entries.find((entry) => entry.language === language && entry.lexicalId === word.lexicalId)
    ?? data.entries.find((entry) => !entry.lexicalId && entry.language === language
      && (word.language === 'de' ? germanKey(entry.spelling) === germanKey(word.spelling) : russianKey(entry.spelling) === russianKey(word.spelling))
      && (!entry.partOfSpeech || entry.partOfSpeech === word.partOfSpeech));
}

export function toggleDictionaryWord(data: Data, word: DictionaryWord, stamp = studyStamp()): Data {
  const existing = linkedEntry(data, word);
  if (existing) {
    const linked = { ...enrich(existing, word, true), lexicalId: word.lexicalId, archived: !existing.archived };
    return { ...data, entries: data.entries.map((entry) => entry.id === existing.id ? linked : entry) };
  }
  const language = studyLanguage(data, word);
  const base = { ...emptyEntry(language, '', new Date(stamp.at)), lexicalId: word.lexicalId };
  const entry = enrich(base, word);
  const initial = modes.filter((mode) => mode !== 'context').map((mode) => ({
    entryId: entry.id, mode, box: 1, dueDay: stamp.day, lastPromotion: null, lapses: 0, lastReviewed: stamp,
  }));
  return {
    ...data, entries: [...data.entries, entry], reviews: [...data.reviews, ...initial],
    settings: data.settings.languages.some(({ code }) => code === language) ? data.settings
      : { ...data.settings, languages: [...data.settings.languages, { code: language, name: word.language === 'de' ? 'German' : 'Russian' }] },
  };
}

export function enrichStored(data: Data, lexicon: Lexicon): Data {
  const flag = lexicon.language === 'de' ? 'germanDictionaryEnriched' : 'dictionaryEnriched';
  if (data.settings[flag]) return data;
  const keyOf = (entry: Entry) => JSON.stringify([entry.language, lexicon.key(entry.spelling)]);
  const counts = new Map<string, number>();
  const linked = new Set(data.entries.flatMap((entry) => entry.lexicalId ? [JSON.stringify([entry.language, entry.lexicalId])] : []));
  for (const entry of data.entries) if (dictionaryLanguage(entry.language) === lexicon.language) {
    const key = keyOf(entry);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return { ...data, settings: { ...data.settings, [flag]: true }, entries: data.entries.map((entry) => {
    if (dictionaryLanguage(entry.language) !== lexicon.language || entry.lexicalId || counts.get(keyOf(entry)) !== 1) return entry;
    const matches = lexicon.exact(entry.spelling).filter((word) => !entry.partOfSpeech || entry.partOfSpeech === word.partOfSpeech);
    if (matches.length !== 1 || linked.has(JSON.stringify([entry.language, matches[0].lexicalId]))) return entry;
    const word = matches[0];
    return { ...enrich(entry, word, true), lexicalId: word.lexicalId };
  }) };
}
