import { ArrowDownUp, ArrowLeft, BookOpenText, ChevronRight, FolderPlus, Plus, Search, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { normalize } from '../domain/answers';
import { enrich, lookup } from '../domain/dictionary';
import type { Enrichment } from '../domain/dictionary';
import { studyStamp } from '../domain/dates';
import { emptyEntry } from '../domain/model';
import type { Data, Entry } from '../domain/model';
import { deleteEntry, saveEntry } from '../domain/vocabulary';
import { AudioButton, Empty, SectionHeader } from './shared';
import type { Commit, Speak } from './shared';

export function Vocabulary({ data, commit, speak, editId, setEditId, busy }: {
  data: Data; commit: Commit; speak: Speak; editId: string | null; setEditId: (id: string | null) => void; busy: boolean;
}) {
  const language = data.settings.language;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<'new' | 'alphabetical'>('new');
  const [creating, setCreating] = useState(false);
  const [collectionName, setCollectionName] = useState('');
  const collections = data.collections.filter((item) => item.language === language);
  const activeFilter = collections.some((item) => item.id === filter) ? filter : '';
  const vocab = data.entries.filter((item) => item.language === language);
  const term = normalize(query);
  const entries = vocab.filter((item) => (!activeFilter || item.collectionId === activeFilter)
    && (!term || [item.spelling, ...item.meanings, ...item.tags].some((value) => normalize(value).includes(term))))
    .sort((a, b) => sort === 'new' ? b.createdAt.localeCompare(a.createdAt) : a.spelling.localeCompare(b.spelling, language));
  if (editId) {
    const entry = data.entries.find((item) => item.id === editId);
    return <Editor key={editId} entry={entry} {...{ data, commit, speak, busy }} defaultCollection={activeFilter} close={() => setEditId(null)} />;
  }

  return <>
    <SectionHeader title="Vocabulary" description={`${vocab.length} words and phrases`}>
      <button className="button primary" onClick={() => setEditId('new')}><Plus size={19} /> Add entry</button>
    </SectionHeader>
    <div className="vocab-controls">
      <label className="search-field"><Search size={20} /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search vocabulary" placeholder="Search spelling, meaning or tags" /></label>
      <button className="icon-button" title={sort === 'new' ? 'Sort alphabetically' : 'Sort by newest'} aria-label={sort === 'new' ? 'Sort alphabetically' : 'Sort by newest'}
        onClick={() => setSort(sort === 'new' ? 'alphabetical' : 'new')}><ArrowDownUp size={19} /></button>
    </div>
    <div className="chips collection-chips">
      <button className="chip" aria-pressed={!activeFilter} onClick={() => setFilter('')}>All entries</button>
      {collections.map((item) => <button key={item.id} className="chip" aria-pressed={activeFilter === item.id} onClick={() => setFilter(item.id)}>{item.name}</button>)}
      <button className="chip" aria-expanded={creating} onClick={() => setCreating(!creating)}><FolderPlus size={16} /> New collection</button>
    </div>
    {creating && <form className="panel panel-pad collection-form" onSubmit={async (event) => {
      event.preventDefault();
      const name = collectionName.trim();
      if (!name) return;
      const id = crypto.randomUUID();
      const result = await commit((current) => {
        if (current.collections.some((item) => item.language === language && item.name.toLowerCase() === name.toLowerCase())) throw new Error('That collection already exists.');
        return { ...current, collections: [...current.collections, { id, language, name }] };
      });
      if (result) { setCreating(false); setCollectionName(''); setFilter(id); }
    }}>
      <label className="field">Collection name<input maxLength={70} value={collectionName} onChange={(event) => setCollectionName(event.target.value)} required /></label>
      <button className="button primary" disabled={busy || !collectionName.trim()}>Create</button>
    </form>}
    {entries.length ? <div className="panel vocab-list">
      {entries.map((entry) => <div className="vocab-row" key={entry.id}>
        <button className="vocab-open" onClick={() => setEditId(entry.id)}>
          <span className="tile-icon"><BookOpenText size={18} /></span>
          <span className="vocab-name"><strong lang={entry.language}>{entry.stressed || entry.spelling}</strong><small>{entry.meanings.join(' · ') || 'Meaning unavailable'}</small></span>
          <ChevronRight className="vocab-chevron" size={18} />
        </button>
        <AudioButton aria-label={`Pronounce ${entry.spelling}`} onClick={() => speak(entry.language, entry.spelling)} />
      </div>)}
    </div> : <Empty title={vocab.length ? 'No matching entries' : 'Your vocabulary is empty'}>
      <p>{vocab.length ? 'Try another search or add an entry to this collection.' : 'Add a word or phrase to start practising.'}</p>
      <button className="button primary" onClick={() => setEditId('new')}><Plus size={17} /> Add entry</button>
    </Empty>}
  </>;
}

const listNames = ['meanings', 'synonyms', 'alternatives', 'englishAlternatives', 'tags'] as const;
const fieldNames = [
  ['stressed', 'Stress-marked spelling'], ['phonetic', 'Beginner phonetics'], ['ipa', 'IPA'], ['partOfSpeech', 'Part of speech'],
  ['gender', 'Gender'], ['aspect', 'Verb aspect'], ['partner', 'Aspectual partner'],
] as const;
const listLabels = { meanings: 'English meanings', synonyms: 'Accepted English synonyms', alternatives: 'Accepted target-language alternatives', englishAlternatives: 'Accepted alternative English wording', tags: 'Tags' };
const split = (value: string) => value.split('|').map((word) => word.trim()).filter(Boolean);
const asLines = (entry: Entry) => ({
  ...Object.fromEntries(listNames.map((field) => [field, entry[field].join(' | ')])) as Record<typeof listNames[number], string>,
  examples: entry.examples.map((item) => `${item.text} | ${item.translation}`).join('\n'),
  contexts: entry.contexts.map((item) => [item.prompt, ...item.answers].join(' | ')).join('\n'),
});

function pairs(value: string) {
  return value.split('\n').map(split).filter((line) => line.length);
}

function Editor({ data, entry, defaultCollection, close, commit, speak, busy }: {
  data: Data; entry?: Entry; defaultCollection: string; close: () => void; commit: Commit; speak: Speak; busy: boolean;
}) {
  const [draft, setDraft] = useState(() => entry ?? emptyEntry(data.settings.language, defaultCollection));
  const [lines, setLines] = useState(() => asLines(draft));
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Enrichment[]>([]);
  const [status, setStatus] = useState('');
  const [editorError, setEditorError] = useState('');
  const [searching, setSearching] = useState(false);
  const request = useRef(0);

  const lookupDictionary = async () => {
    const token = ++request.current;
    setSearching(true);
    setStatus('');
    setMatches([]);
    try {
      const result = await lookup(query, draft.language);
      if (request.current !== token) return;
      setMatches(result.matches);
      setStatus(!result.supported ? 'This language supports manual entry and imports. An offline dictionary is unavailable.'
        : result.partial ? 'Part of the dictionary could not be opened.' : result.matches.length ? '' : 'No matches in the bundled dictionary. You can enter the details yourself.');
    } catch (error) {
      if (request.current === token) setStatus(error instanceof Error ? error.message : 'Dictionary lookup failed.');
    } finally {
      if (request.current === token) setSearching(false);
    }
  };

  const collections = data.collections.filter((item) => item.language === draft.language);
  const setText = (field: keyof Entry, value: string) => setDraft((current) => ({ ...current, [field]: value }));
  return <>
    <div className="editor-top"><button className="text-button" onClick={close}><ArrowLeft size={17} /> Vocabulary</button></div>
    <SectionHeader title={entry ? 'Edit entry' : 'Add entry'} />
    <section className="panel panel-pad">
      <div className="section-line"><div><h2>Dictionary lookup</h2><p>Search in Russian or English and review the imported fields.</p></div></div>
      <form className="lookup-form" onSubmit={(event) => { event.preventDefault(); void lookupDictionary(); }}>
        <label className="search-field"><Search size={19} /><input aria-label="Search dictionary" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. вода or water" /></label>
        <button className="button secondary" disabled={!query.trim() || searching}>{searching ? 'Searching…' : 'Look up'}</button>
      </form>
      {status && <p className="inline-notice" role="status">{status}</p>}
      {matches.length > 0 && <div className="lookup-results" aria-label="Dictionary results">
        {matches.map((result, index) => <button key={index} className="lookup-result" type="button" onClick={() => {
          const updated = enrich(draft, result);
          setDraft(updated);
          const enriched = asLines(updated);
          setLines((current) => Object.fromEntries(Object.entries(enriched).map(([field, value]) => {
            const provided = field === 'examples' ? result.examples : field === 'contexts' ? result.contexts : result[field as typeof listNames[number]];
            return [field, provided?.length ? value : current[field as keyof typeof current]];
          })) as typeof current);
          setMatches([]);
          setStatus('Dictionary fields ready to review. Empty fields can be completed manually.');
        }}><span><strong lang={draft.language}>{result.stressed || result.spelling}</strong><small>{result.meanings.join(' · ')}</small></span>
          <span className="small muted">{result.partOfSpeech && `${result.partOfSpeech} · `}{result.source.name}</span></button>)}
      </div>}
    </section>
    <form className="panel panel-pad entry-form" onSubmit={async (event) => {
      event.preventDefault();
      const contexts = pairs(lines.contexts);
      if (contexts.some((line) => line.length < 2)) {
        setEditorError('Each context line needs a prompt and an accepted answer separated by |.');
        return;
      }
      setEditorError('');
      const updated: Entry = {
        ...draft, meanings: split(lines.meanings), tags: split(lines.tags), synonyms: split(lines.synonyms), alternatives: split(lines.alternatives), englishAlternatives: split(lines.englishAlternatives),
        examples: pairs(lines.examples).map(([text, ...translation]) => ({ text, translation: translation.join(' | ') })),
        contexts: contexts.map(([prompt, ...answers]) => ({ prompt, answers })),
      };
      if (await commit((current) => saveEntry(current, updated))) close();
    }}>
      <div className="fields-grid"><label className="field">Language<select value={draft.language} disabled={Boolean(entry)} onChange={(event) => {
        const language = event.target.value;
        request.current++;
        setSearching(false);
        setMatches([]);
        setStatus('');
        setDraft((current) => ({ ...current, language, collectionId: '' }));
      }}>{data.settings.languages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
        <label className="field">Collection<select value={draft.collectionId} onChange={(event) => setText('collectionId', event.target.value)}>
          <option value="">Uncollected</option>{collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
      <label className="field">Original spelling<input lang={draft.language} value={draft.spelling} maxLength={1000} required placeholder="Enter a word or phrase" onChange={(event) => setText('spelling', event.target.value)} /></label>
      <label className="field">English meanings<input value={lines.meanings} maxLength={3000} placeholder="Separate meanings with |" onChange={(event) => setLines({ ...lines, meanings: event.target.value })} /></label>
      {!!draft.spelling.trim() && <div className="action-row"><AudioButton onClick={() => speak(draft.language, draft.spelling)}>Pronounce</AudioButton></div>}
      <details className="editor-details"><summary>Linguistic details</summary>
        <p className="muted small">Blank fields are unavailable. Fill in any details you can verify.</p>
        <div className="fields-grid">{fieldNames.map(([field, label]) => <label key={field} className="field">{label}
          <input value={draft[field]} maxLength={1000} onChange={(event) => setText(field, event.target.value)} /></label>)}
          <label className="field">Difficulty<select value={draft.difficulty} onChange={(event) => setText('difficulty', event.target.value)}>
            <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label></div>
        <label className="field">Grammatical notes<textarea rows={2} value={draft.grammar} maxLength={6000} onChange={(event) => setText('grammar', event.target.value)} /></label>
        <label className="field">Inflections<textarea rows={3} value={draft.inflections} maxLength={10000} onChange={(event) => setText('inflections', event.target.value)} /></label>
        {listNames.filter((field) => field !== 'meanings').map((field) => <label className="field" key={field}>{listLabels[field]}
          <input value={lines[field]} maxLength={3000} placeholder="Separate items with |" onChange={(event) => setLines({ ...lines, [field]: event.target.value })} /></label>)}
      </details>
      <details className="editor-details"><summary>Examples and context practice</summary>
        <label className="field">Examples<textarea rows={3} value={lines.examples} maxLength={10000}
          placeholder="Sentence | English translation" onChange={(event) => setLines({ ...lines, examples: event.target.value })} /></label>
        <label className="field">Context prompts<textarea rows={3} value={lines.contexts} maxLength={10000}
          placeholder="Prompt | Expected answer | Accepted alternative" onChange={(event) => setLines({ ...lines, contexts: event.target.value })} /></label>
        <p className="muted small">Enter one example or prompt per line. Prompts rotate during contextual review.</p>
      </details>
      <details className="editor-details"><summary>Source and provenance</summary>
        {(['name', 'url', 'license'] as const).map((field) => <label className="field" key={field}>Source {field}
          <input value={draft.source[field]} maxLength={2000} onChange={(event) => setDraft({ ...draft, source: { ...draft.source, [field]: event.target.value } })} /></label>)}
        {entry && <p className="muted small">Created {entry.createdAt.slice(0, 10)} · Updated {entry.updatedAt.slice(0, 10)}</p>}
      </details>
      {editorError && <p className="inline-notice" role="alert">{editorError}</p>}
      <div className="section-line start-line">
        {entry && <button className="button danger" type="button" disabled={busy} onClick={async () => {
          if (!window.confirm(`Delete “${entry.spelling}” from your vocabulary?`)) return;
          if (await commit((current) => deleteEntry(current, entry.id, studyStamp()))) close();
        }}><Trash2 size={17} /> Delete entry</button>}
        <button className="button primary" disabled={busy || !draft.spelling.trim()}>Save entry</button>
      </div>
    </form>
  </>;
}
