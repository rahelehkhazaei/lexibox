import { ArrowLeft, Bookmark, BookmarkCheck, ChevronRight, Delete, Keyboard, Search, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { linkedEntry, russianKey, toggleDictionaryWord } from '../domain/dictionary';
import type { DictionaryMatch, DictionaryWord, Lexicon } from '../domain/dictionary';
import { rankExamples, offlineExamples, sentenceContext } from '../domain/examples';
import type { Data } from '../domain/model';
import { phoneticsFor } from '../domain/phonetics';
import { useDictionaryContext } from './DictionaryContext';
import { ExampleCard, useExamples } from './EntryExamples';
import { AudioButton } from './shared';
import type { Commit, Speak } from './shared';

function rememberSearch(commit: Commit, query: string) {
  const clean = query.trim().slice(0, 100);
  if (!clean) return;
  void commit((data) => {
    const current = data.settings.recentSearches ?? [];
    const key = russianKey(clean);
    const searches = [clean, ...current.filter((item) => russianKey(item) !== key)].slice(0, 12);
    return searches[0] === current[0] ? data : { ...data, settings: { ...data.settings, recentSearches: searches } };
  });
}

function SaveWord({ data, word, commit, lexicon, labeled = false }: {
  data: Data; word: DictionaryWord; commit: Commit; lexicon?: Lexicon; labeled?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const existing = linkedEntry(data, word);
  const saved = Boolean(existing && !existing.archived);
  const title = `${saved ? 'Unsave' : 'Save'} ${word.spelling}`;
  const save = async () => {
    setPending(true);
    try {
      const updated = await commit((current) => toggleDictionaryWord(current, word));
      const entry = updated && linkedEntry(updated, word);
      if (!updated || !entry || entry.archived || entry.contexts.length || !lexicon) return;
      void offlineExamples(russianKey(word.spelling)).then((examples) => {
        const ranked = rankExamples(examples, word.spelling, word.meanings, updated, lexicon);
        const prompt = ranked.map((example) => sentenceContext(word, example, lexicon)).find(Boolean);
        if (!prompt) return;
        return commit((current) => {
          const target = current.entries.find((item) => item.id === entry.id);
          if (!target || target.contexts.length || target.archived) return current;
          return { ...current, entries: current.entries.map((item) => item === target ? { ...item, contexts: [prompt] } : item) };
        });
      }).catch(() => undefined);
    } finally { setPending(false); }
  };
  return <button type="button" className={labeled ? 'button secondary dictionary-save' : 'icon-button dictionary-save'}
    title={title} aria-label={title} aria-pressed={saved} disabled={pending} onClick={() => void save()}>
    {saved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
    {labeled && (saved ? 'Saved' : 'Save word')}
  </button>;
}

const rows = ['йцукенгшщзхъё', 'фывапролджэ', 'ячсмитьбю'];
function CyrillicKeyboard({ type }: { type: (char: string) => void }) {
  return <div className="cyrillic-keyboard" aria-label="Russian keyboard">
    {rows.map((row) => <div key={row}>{Array.from(row, (letter) => <button key={letter} type="button" lang="ru" onClick={() => type(letter)}>{letter}</button>)}</div>)}
    <div><button className="keyboard-space" type="button" onClick={() => type(' ')}>Space</button><button type="button" aria-label="Backspace" onClick={() => type('backspace')}><Delete size={17} /></button></div>
  </div>;
}

export function Dictionary({ data, query, setQuery, selected, select, lexicon, loadingError, retry, commit, speak, returnToPractice }: {
  data: Data; query: string; setQuery: (value: string) => void; selected: DictionaryMatch | null; select: (value: DictionaryMatch | null) => void;
  lexicon?: Lexicon; loadingError: string; retry: () => void; commit: Commit; speak: Speak; returnToPractice?: () => void;
}) {
  const delayed = useDeferredValue(query);
  const [keyboard, setKeyboard] = useState(false);
  const results = useMemo(() => lexicon?.search(delayed) ?? [], [lexicon, delayed]);
  const input = useRef<HTMLInputElement>(null);
  const type = (char: string) => {
    const start = input.current?.selectionStart ?? query.length;
    const end = input.current?.selectionEnd ?? start;
    const next = char === 'backspace' ? query.slice(0, start === end ? Math.max(0, start - 1) : start) + query.slice(end) : query.slice(0, start) + char + query.slice(end);
    select(null);
    setQuery(next.slice(0, 100));
    const caret = char === 'backspace' ? (start === end ? Math.max(0, start - 1) : start) : start + 1;
    requestAnimationFrame(() => input.current?.setSelectionRange(caret, caret));
  };
  return <div className="dictionary-page">
    {returnToPractice && <button className="text-button" onClick={returnToPractice}><ArrowLeft size={17} /> Return to practice</button>}
    {selected ? <button className="text-button" onClick={() => select(null)}><ArrowLeft size={17} /> Search results</button>
      : <header className="dictionary-heading"><h1>Dictionary</h1><p>Russian ↔ English</p></header>}
    <form className="dictionary-search" onSubmit={(event) => {
      event.preventDefault();
      rememberSearch(commit, query);
      if (results[0] && delayed === query) select(results[0]);
    }}>
      <label className="search-field"><Search size={20} /><input ref={input} aria-label="Search dictionary" enterKeyHint="search" value={query} maxLength={100}
        inputMode={keyboard ? 'none' : 'search'} placeholder="Search in Russian or English" autoComplete="off" autoCorrect="off" spellCheck={false}
        onChange={(event) => { select(null); setQuery(event.target.value); }} />
        {query && <button type="button" className="dictionary-clear" aria-label="Clear search" onClick={() => { select(null); setQuery(''); }}><X size={16} /></button>}</label>
      <button className="icon-button" aria-label="Russian keyboard" aria-pressed={keyboard} type="button" onClick={() => { setKeyboard(!keyboard); input.current?.blur(); }}>
        <Keyboard size={20} />
      </button>
    </form>
    {keyboard && <CyrillicKeyboard type={type} />}
    {selected ? <DictionaryArticle key={selected.word.lexicalId} match={selected} {...{ data, commit, lexicon, speak }} />
      : loadingError ? <div className="dictionary-empty" role="alert"><p>{loadingError}</p><button className="button secondary" onClick={retry}>Try again</button></div>
        : !lexicon ? <p className="dictionary-empty" role="status">Loading offline dictionary…</p>
          : !query.trim() ? <div className="dictionary-empty">
            {data.settings.recentSearches?.length ? <><h2>Recent searches</h2><div className="chips">
              {data.settings.recentSearches.map((item) => <button className="chip" key={item} onClick={() => setQuery(item)}>{item}</button>)}
            </div></> : <p>Try <button className="text-button" onClick={() => setQuery('книга')}>книга</button> or <button className="text-button" onClick={() => setQuery('read')}>read</button>.</p>}
          </div> : !results.length && delayed === query ? <p className="dictionary-empty" role="status">No offline matches for “{query}”. Try a shorter search.</p>
            : <ul className="dictionary-results" aria-label="Dictionary matches">
              {results.map((match) => {
                const { word } = match;
                return <li key={word.lexicalId}>
                  <AudioButton className="icon-button dictionary-word-audio" aria-label={`Pronounce ${word.spelling}`} onClick={() => speak('ru', word.spelling)} />
                  <button type="button" className="dictionary-result" onClick={() => { rememberSearch(commit, query); select(match); setKeyboard(false); }}>
                    <strong lang="ru">{word.stressed || word.spelling}</strong>
                    <span className="dictionary-meta">{[match.formLabel, word.partOfSpeech, word.gender].filter(Boolean).join(' · ')}</span>
                    <span>{word.meanings.slice(0, 3).join(' · ')}</span>
                  </button>
                  <SaveWord {...{ data, word, commit, lexicon }} />
                </li>;
              })}
            </ul>}
  </div>;
}

function DictionaryArticle({ match, data, commit, lexicon, speak }: {
  match: DictionaryMatch; data: Data; commit: Commit; lexicon?: Lexicon; speak: Speak;
}) {
  const word = match.word;
  const entry = linkedEntry(data, word);
  const examples = useExamples('ru', word.spelling, entry?.examples);
  const [expanded, setExpanded] = useState<Record<number, number>>({});
  const guide = phoneticsFor({ spelling: word.spelling, stressed: word.stressed ?? '', phonetic: word.phonetic ?? '', language: 'ru' });
  const primary = word.senses.map((sense) => rankExamples(examples.examples, word.spelling, sense, data, lexicon, true));
  const others = primary.some((list) => list.length) ? [] : rankExamples(examples.examples, word.spelling, [], data, lexicon);
  return <article className="dictionary-article" key={word.lexicalId}>
    <header>
      <div className="section-line"><h1 lang="ru">{word.stressed || word.spelling}</h1><SaveWord {...{ data, word, commit, lexicon }} labeled /></div>
      {(word.ipa || guide) && <p className="dictionary-meta">{word.ipa ?? guide?.text}</p>}
      <div className="action-row"><AudioButton onClick={() => speak('ru', word.spelling)}>Pronounce</AudioButton>
        <AudioButton onClick={() => speak('ru', word.spelling, true)}>Slow</AudioButton></div>
      {[word.partOfSpeech, word.gender, word.aspect, word.grammar].some(Boolean) &&
        <p className="dictionary-meta">{[word.partOfSpeech, word.gender, word.aspect, word.grammar].filter(Boolean).join(' · ')}</p>}
      {match.formLabel && <p className="dictionary-form"><span lang="ru">{match.matchedForm}</span> · {match.formLabel}</p>}
    </header>
    <ol className="dictionary-senses">
      {word.senses.map((sense, i) => {
        const list = primary[i];
        const example = list[(expanded[i] ?? 0) % list.length];
        return <li key={sense.join('|')}>
          <div className="sense-content"><h2>{sense.join(', ')}</h2>
          {example && <ExampleCard example={example} language="ru" spelling={word.spelling} speak={speak} index={i} />}
          {list.length > 1 && <button className="text-button" onClick={() => setExpanded({ ...expanded, [i]: (expanded[i] ?? 0) + 1 })}>Another example</button>}</div>
        </li>;
      })}
    </ol>
    {examples.loading && <p className="dictionary-meta" role="status">Finding offline examples…</p>}
    {others.length > 0 && <section className="dictionary-other"><h2>Example for this spelling</h2><ExampleCard example={others[0]} language="ru" spelling={word.spelling} speak={speak} /></section>}
    {!examples.loading && !examples.examples.length && <p className="dictionary-meta">No bilingual example is available for this spelling.</p>}
    {(word.inflections || word.partner) && <details className="dictionary-grammar"><summary>Word forms and grammar</summary>
      {word.partner && <p>Aspectual partner · <span lang="ru">{word.partner}</span></p>}
      {word.inflections && <dl className="dictionary-forms">{word.inflections.split('\n').map((line) => {
        const split = line.indexOf(':');
        return <div key={line}><dt>{line.slice(0, split)}</dt><dd lang="ru">{line.slice(split + 1).trim()}</dd></div>;
      })}</dl>}
    </details>}
    <details className="dictionary-grammar"><summary>Dictionary source</summary><p>{word.source.name}{word.source.license && ` · ${word.source.license}`}</p></details>
  </article>;
}

export function QuickDictionary({ form, speak, close }: { form: string; speak: Speak; close: () => void }) {
  const context = useDictionaryContext();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const matches = context?.lexicon?.resolve(form) ?? [];
  const found = matches[0];
  return <dialog ref={dialog} className="confirm-dialog quick-dictionary" onCancel={(event) => { event.preventDefault(); close(); }} aria-label="Word lookup">
    <div className="section-line"><h2 lang="ru">{form}</h2><button className="icon-button" aria-label="Close word lookup" onClick={close}><X size={19} /></button></div>
    {found && context ? <>
      <p className="dictionary-meta"><strong lang="ru">{found.word.stressed ?? found.word.spelling}</strong> {found.formLabel && `· ${found.formLabel}`}</p>
      <p>{found.word.meanings.slice(0, 4).join(' · ')}</p>
      <div className="action-row"><AudioButton onClick={() => speak('ru', found.word.spelling)}>Pronounce</AudioButton>
        <SaveWord word={found.word} data={context.data} commit={context.commit} lexicon={context.lexicon} labeled /></div>
      <button className="text-button" onClick={() => { context.open(found); close(); }}>Full dictionary entry <ChevronRight size={17} /></button>
      {matches.length > 1 && <p className="dictionary-meta">Other grammatical matches may appear in search results.</p>}
    </> : <p>No exact match in the offline dictionary.</p>}
  </dialog>;
}
