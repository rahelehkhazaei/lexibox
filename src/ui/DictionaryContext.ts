import { createContext, useContext, useEffect, useState } from 'react';
import { dictionaryIndex } from '../domain/dictionary';
import type { DictionaryMatch, Lexicon } from '../domain/dictionary';
import type { Data } from '../domain/model';
import type { Commit } from './shared';

export const DictionaryContext = createContext<{
  data: Data; lexicon?: Lexicon; commit: Commit;
  inspect: (form: string) => void; open: (match: DictionaryMatch) => void;
} | null>(null);

export const useDictionaryContext = () => useContext(DictionaryContext);

export function useLexicon() {
  const [lexicon, setLexicon] = useState<Lexicon>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void dictionaryIndex().then(
      (value) => { if (active) setLexicon(value); },
      () => { if (active) setError('The offline dictionary couldn’t open.'); },
    );
    return () => { active = false; };
  }, [retry]);
  return { lexicon, error, retry: () => { setError(''); setRetry((value) => value + 1); } };
}
