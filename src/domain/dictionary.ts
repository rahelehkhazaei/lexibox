import { normalize } from './answers';
import type { Entry } from './model';
import { initialData } from './starter';

export type Enrichment = Pick<Entry, 'spelling' | 'meanings' | 'source'> & Partial<Entry>;
export interface VocabularyProvider {
  name: string;
  supports(language: string): boolean;
  lookup(query: string, language: string): Promise<Enrichment[]>;
}

const starter = initialData().entries;
const starterProvider: VocabularyProvider = {
  name: 'LexiBox starter',
  supports: (language) => language === 'ru',
  async lookup(query) {
    return ranked(starter, query).map((entry) => ({
      spelling: entry.spelling, stressed: entry.stressed, meanings: entry.meanings, synonyms: entry.synonyms,
      ipa: entry.ipa, phonetic: entry.phonetic, partOfSpeech: entry.partOfSpeech, gender: entry.gender,
      grammar: entry.grammar, inflections: entry.inflections, aspect: entry.aspect, examples: entry.examples,
      contexts: entry.contexts, source: entry.source,
    }));
  },
};

const source = {
  name: 'OpenRussian dictionary (adapted)',
  url: 'https://en.openrussian.org',
  license: 'CC BY-SA 4.0',
};
type DictionaryEntry = Omit<Enrichment, 'source'>;
let dictionary: Promise<DictionaryEntry[]> | undefined;

function rank(input: string, candidate: string): number {
  const match = normalize(candidate);
  if (match === input) return 4;
  if (match.startsWith(input)) return 3;
  if (match.split(' ').some((part) => part === input)) return 2;
  return match.includes(input) ? 1 : 0;
}

function ranked<T extends Pick<Entry, 'spelling' | 'meanings'>>(entries: T[], query: string): T[] {
  const normalized = normalize(query);
  if (!normalized) return [];
  return entries
    .map((item) => ({ item, rank: Math.max(rank(normalized, item.spelling), ...item.meanings.map((meaning) => rank(normalized, meaning))) }))
    .filter((match) => match.rank > 0).sort((a, b) => b.rank - a.rank)
    .slice(0, 12).map(({ item }) => item);
}

const openRussian: VocabularyProvider = {
  name: 'OpenRussian',
  supports: (language) => language === 'ru',
  async lookup(query) {
    dictionary ??= fetch(`${import.meta.env.BASE_URL}dictionary/openrussian.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error('The offline dictionary could not be opened.');
        return await response.json() as DictionaryEntry[];
      }).catch((error: unknown) => { dictionary = undefined; throw error; });
    return ranked(await dictionary, query).map((item) => ({ ...item, source }));
  },
};

export async function lookup(query: string, language: string, providers = [starterProvider, openRussian]) {
  const available = providers.filter((provider) => provider.supports(language));
  const results = await Promise.allSettled(available.map((provider) => provider.lookup(query, language)));
  const matches = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
  return {
    matches: ranked(matches, query),
    supported: available.length > 0,
    partial: results.some((result) => result.status === 'rejected'),
  };
}

export function enrich(entry: Entry, result: Enrichment): Entry {
  const next = { ...entry };
  const fields = ['stressed', 'phonetic', 'ipa', 'partOfSpeech', 'gender', 'grammar', 'inflections', 'aspect', 'partner'] as const;
  const lists = ['meanings', 'synonyms', 'alternatives', 'englishAlternatives', 'examples', 'contexts'] as const;
  for (const field of fields) if (result[field]) next[field] = result[field];
  for (const list of lists) Object.assign(next, result[list]?.length ? { [list]: result[list] } : {});
  return { ...next, spelling: result.spelling, source: result.source };
}
