import { useEffect, useMemo, useState } from 'react';
import { dictionaryLanguage } from '../domain/dictionary';
import { exampleId, exampleKey, learningProfile, lemmasFor, offlineExamples, rankExamples, rememberExample, sentenceWords } from '../domain/examples';
import type { AttributedExample } from '../domain/examples';
import type { Example } from '../domain/model';
import { emptyLibrary } from '../domain/library';
import { useDictionaryContext, useLexicon } from './DictionaryContext';
import { AudioButton } from './shared';
import type { Speak } from './shared';

const noLibrary = emptyLibrary();

export function useExamples(language: string, spelling: string, supplied: Example[] = []) {
  const key = supplied.length ? '' : exampleKey(language, spelling);
  const [result, setResult] = useState<{ key: string; language: string; examples: AttributedExample[]; failed?: boolean }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    void offlineExamples(key, language).then(
      (examples) => { if (active) setResult({ key, language, examples }); },
      () => { if (active) setResult({ key, language, examples: [], failed: true }); },
    );
    return () => { active = false; };
  }, [key, language]);
  const current = result?.key === key && result.language === language ? result : undefined;
  return { examples: supplied.length ? supplied : current?.examples ?? [],
    loading: Boolean(key && !current), failed: current?.failed };
}

function useExampleLexicon(language: string) {
  const preferred = useDictionaryContext()?.lexicon;
  const base = dictionaryLanguage(language);
  const fallback = useLexicon(preferred?.language === base ? undefined : base);
  return preferred?.language === base ? preferred : fallback.lexicon;
}

export function ExampleCard({ example, language, speak, spelling, index = 0 }: {
  example: AttributedExample; language: string; speak: Speak; spelling: string; index?: number;
}) {
  const context = useDictionaryContext();
  const lexicon = useExampleLexicon(language);
  const target = exampleKey(language, spelling);
  const { credit } = example;
  const profile = useMemo(() => learningProfile(context?.data ?? noLibrary, undefined, language).profile, [context?.data, language]);
  const parts: React.ReactNode[] = [];
  let offset = 0;
  if (target) {
    for (const match of example.text.matchAll(sentenceWords(language))) {
      const [word] = match;
      const at = match.index ?? 0;
      parts.push(example.text.slice(offset, at));
      const lemmas = lemmasFor(word, lexicon, language);
      const isTarget = lemmas.includes(target) || (target.includes(' ') && target.split(' ').includes(exampleKey(language, word)));
      const status = lemmas.map((lemma) => profile.get(lemma)?.status).find(Boolean);
      const color = isTarget ? 'target-token' : status && context?.data.settings.exampleHighlights !== false
        ? status === 'mastered' ? 'mastered-token' : 'known-token' : '';
      parts.push(context && lexicon ? <button className={`sentence-token ${color}`} type="button" key={at}
        onClick={() => context.inspect(word, language)} aria-label={`Look up ${word}`}>{word}</button>
        : <span className={color} key={at}>{word}</span>);
      offset = at + word.length;
    }
  }
  parts.push(example.text.slice(offset));
  return <div className="example-card">
    <div className="example">
      <div><strong lang={language}>{parts}</strong>{example.translation && <p>{example.translation}</p>}</div>
      <div className="example-audio">
        <AudioButton className="icon-button" aria-label={`Play example ${index + 1}`} onClick={() => speak(language, example.text)} />
        <AudioButton className="text-button" aria-label={`Play example ${index + 1} slowly`} onClick={() => speak(language, example.text, true)}>Slow</AudioButton>
      </div>
    </div>
    {credit && <details className="example-source">
      <summary>Source and credits</summary>
      <p>Tatoeba · CC BY 2.0 FR</p>
      <p>{dictionaryLanguage(language) === 'de' ? 'German' : 'Russian'} by <a href={`https://tatoeba.org/en/sentences/show/${credit.targetId}`} target="_blank" rel="noreferrer">{credit.targetAuthor}</a>
        {' · '}English by <a href={`https://tatoeba.org/en/sentences/show/${credit.englishId}`} target="_blank" rel="noreferrer">{credit.englishAuthor}</a></p>
    </details>}
  </div>;
}

export function EntryExamples({ language, spelling, examples, speak, emptyText, action, meanings, reviewNumber }: {
  language: string; spelling: string; examples: Example[]; speak: Speak; emptyText?: string; action?: React.ReactNode;
  meanings?: string[]; reviewNumber?: number;
}) {
  const context = useDictionaryContext();
  const lexicon = useExampleLexicon(language);
  const data = context?.data ?? noLibrary;
  const suggestions = useExamples(language, spelling, examples);
  const [chosen, setChosen] = useState<AttributedExample>();
  const ranked = useMemo(() => examples.length ? examples : rankExamples(suggestions.examples, spelling, meanings ?? [], data, lexicon, false, language),
    [suggestions.examples, spelling, meanings, data, lexicon, language, examples]);
  const offset = reviewNumber === undefined || !ranked.length ? 0 : Math.max(0, reviewNumber) % Math.min(ranked.length, 3);
  const visible = chosen ?? ranked[offset];
  const remember = (example: AttributedExample) => {
    if (context && !examples.length) void context.commit((current) => rememberExample(current, spelling, example, language));
  };
  if (!visible && !emptyText && !suggestions.loading) return null;
  return <section className="entry-examples" aria-label="Example sentences">
    <h3>Example sentence</h3>
    {visible ? <>
      <ExampleCard example={visible} {...{ language, speak, spelling }} />
      {ranked.length > 1 && <button className="text-button" type="button" onClick={() => {
        const at = ranked.findIndex((example) => exampleId(example) === exampleId(visible));
        const next = ranked[(at + 1) % ranked.length];
        setChosen(next);
        if (!examples.length) {
          remember(visible);
          remember(next);
        }
      }}>Another example</button>}
    </> : <p className="muted small" role={suggestions.loading ? 'status' : undefined}>
      {suggestions.loading ? 'Finding an example…' : suggestions.failed ? 'Offline examples couldn’t open.' : emptyText}
    </p>}
    {action}
  </section>;
}
