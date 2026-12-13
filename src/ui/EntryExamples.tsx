import { useEffect, useMemo, useState } from 'react';
import { exampleId, exampleKey, learningProfile, lemmasFor, offlineExamples, rankExamples, rememberExample, sentenceWords } from '../domain/examples';
import type { AttributedExample } from '../domain/examples';
import type { Example } from '../domain/model';
import { emptyLibrary } from '../domain/library';
import { useDictionaryContext } from './DictionaryContext';
import { AudioButton } from './shared';
import type { Speak } from './shared';

const noLibrary = emptyLibrary();

export function useExamples(language: string, spelling: string, supplied: Example[] = []) {
  const key = supplied.length ? '' : exampleKey(language, spelling);
  const [result, setResult] = useState<{ key: string; examples: AttributedExample[]; failed?: boolean }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    void offlineExamples(key).then(
      (examples) => { if (active) setResult({ key, examples }); },
      () => { if (active) setResult({ key, examples: [], failed: true }); },
    );
    return () => { active = false; };
  }, [key]);
  return { examples: supplied.length ? supplied : result?.key === key ? result.examples : [],
    loading: Boolean(key && result?.key !== key), failed: result?.key === key && result.failed };
}

export function ExampleCard({ example, language, speak, spelling, index = 0 }: {
  example: AttributedExample; language: string; speak: Speak; spelling: string; index?: number;
}) {
  const context = useDictionaryContext();
  const target = exampleKey(language, spelling);
  const { credit } = example;
  const profile = useMemo(() => learningProfile(context?.data ?? noLibrary).profile, [context?.data]);
  const parts: React.ReactNode[] = [];
  let offset = 0;
  if (target) {
    for (const match of example.text.matchAll(sentenceWords)) {
      const [word] = match;
      const at = match.index ?? 0;
      parts.push(example.text.slice(offset, at));
      const lemmas = lemmasFor(word, context?.lexicon);
      const isTarget = lemmas.includes(target) || (target.includes(' ') && target.split(' ').includes(exampleKey(language, word)));
      const status = lemmas.map((lemma) => profile.get(lemma)?.status).find(Boolean);
      const color = isTarget ? 'target-token' : status && context?.data.settings.exampleHighlights !== false
        ? status === 'mastered' ? 'mastered-token' : 'known-token' : '';
      parts.push(context?.lexicon ? <button className={`sentence-token ${color}`} type="button" key={at}
        onClick={() => context.inspect(word)} aria-label={`Look up ${word}`}>{word}</button>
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
      <p>Russian by <a href={`https://tatoeba.org/en/sentences/show/${credit.russianId}`} target="_blank" rel="noreferrer">{credit.russianAuthor}</a>
        {' · '}English by <a href={`https://tatoeba.org/en/sentences/show/${credit.englishId}`} target="_blank" rel="noreferrer">{credit.englishAuthor}</a></p>
    </details>}
  </div>;
}

export function EntryExamples({ language, spelling, examples, speak, emptyText, action, meanings, reviewNumber }: {
  language: string; spelling: string; examples: Example[]; speak: Speak; emptyText?: string; action?: React.ReactNode;
  meanings?: string[]; reviewNumber?: number;
}) {
  const context = useDictionaryContext();
  const data = context?.data ?? noLibrary;
  const suggestions = useExamples(language, spelling, examples);
  const [chosen, setChosen] = useState<AttributedExample>();
  const ranked = useMemo(() => examples.length ? examples : rankExamples(suggestions.examples, spelling, meanings ?? [], data, context?.lexicon),
    [suggestions.examples, spelling, meanings, data, context?.lexicon, examples]);
  const offset = reviewNumber === undefined || !ranked.length ? 0 : Math.max(0, reviewNumber) % Math.min(ranked.length, 3);
  const visible = chosen ?? ranked[offset];
  const remember = (example: AttributedExample) => {
    if (context && !examples.length) void context.commit((current) => rememberExample(current, spelling, example));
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
