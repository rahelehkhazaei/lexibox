import { useEffect, useState } from 'react';
import { exampleKey, offlineExample } from '../domain/examples';
import type { AttributedExample } from '../domain/examples';
import type { Example } from '../domain/model';
import { AudioButton } from './shared';
import type { Speak } from './shared';

function useOfflineExample(key: string) {
  const [result, setResult] = useState<{ key: string; example?: AttributedExample; failed?: boolean }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    void offlineExample(key).then(
      (example) => { if (active) setResult({ key, example }); },
      () => { if (active) setResult({ key, failed: true }); },
    );
    return () => { active = false; };
  }, [key]);
  return result?.key === key ? result : undefined;
}

function ExampleCard({ example, language, speak, index }: {
  example: AttributedExample; language: string; speak: Speak; index: number;
}) {
  const { credit } = example;
  return <div className="example-card">
    <div className="example">
      <div><strong lang={language}>{example.text}</strong>{example.translation && <p>{example.translation}</p>}</div>
      <AudioButton className="icon-button" aria-label={`Play example ${index + 1}`} onClick={() => speak(language, example.text)} />
    </div>
    {credit && <details className="example-source">
      <summary>Source and credits</summary>
      <p>Tatoeba · CC BY 2.0 FR</p>
      <p>Russian by <a href={`https://tatoeba.org/en/sentences/show/${credit.russianId}`} target="_blank" rel="noreferrer">{credit.russianAuthor}</a>
        {' · '}English by <a href={`https://tatoeba.org/en/sentences/show/${credit.englishId}`} target="_blank" rel="noreferrer">{credit.englishAuthor}</a></p>
    </details>}
  </div>;
}

export function EntryExamples({ language, spelling, examples, speak, emptyText, action }: {
  language: string; spelling: string; examples: Example[]; speak: Speak; emptyText?: string; action?: React.ReactNode;
}) {
  const key = examples.length ? '' : exampleKey(language, spelling);
  const offline = useOfflineExample(key);
  const shown = examples.length ? examples : offline?.example ? [offline.example] : [];
  if (!shown.length && !emptyText && !key) return null;
  if (!shown.length && !emptyText && offline) return null;
  return <section className="entry-examples" aria-label="Example sentences">
    <h3>{shown.length > 1 ? 'Example sentences' : 'Example sentence'}</h3>
    {shown.length ? <>
      <ExampleCard example={shown[0]} {...{ language, speak }} index={0} />
      {shown.length > 1 && <details className="example-more">
        <summary>{shown.length - 1} more {shown.length === 2 ? 'example' : 'examples'}</summary>
        {shown.slice(1).map((example, i) => <ExampleCard key={i} example={example} {...{ language, speak }} index={i + 1} />)}
      </details>}
    </> : <p className="muted small" role={key && !offline ? 'status' : undefined}>
      {key && !offline ? 'Looking for an example…' : offline?.failed ? 'Offline examples couldn’t open.' : emptyText}
    </p>}
    {action}
  </section>;
}
