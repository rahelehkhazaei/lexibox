import { createContext, useContext, useEffect, useState } from 'react';
import { dictionaryIndex } from '../domain/dictionary';
import type { DictionaryLanguage, DictionaryMatch, Lexicon } from '../domain/dictionary';
import type { Data } from '../domain/model';
import type { Commit } from './shared';

export const DictionaryContext = createContext<{
  data: Data; lexicon?: Lexicon; commit: Commit;
  inspect: (form: string, language: string) => void; open: (match: DictionaryMatch) => void;
} | null>(null);

export const useDictionaryContext = () => useContext(DictionaryContext);

export function useLexicon(language?: DictionaryLanguage) {
  const [state, setState] = useState<{ language: DictionaryLanguage; lexicon?: Lexicon; error?: string }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!language) return;
    let active = true;
    void dictionaryIndex(language).then(
      (lexicon) => { if (active) setState({ language, lexicon }); },
      () => { if (active) setState({ language, error: 'The offline dictionary couldn’t open.' }); },
    );
    return () => { active = false; };
  }, [language, retry]);
  const current = state?.language === language ? state : undefined;
  return { lexicon: current?.lexicon, error: current?.error ?? '', retry: () => { setState(undefined); setRetry((value) => value + 1); } };
}
