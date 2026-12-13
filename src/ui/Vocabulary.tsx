import { ArrowLeft, ChevronRight, Download, Ellipsis, FileUp, FolderPlus, ListChecks, ListFilter, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { normalize } from '../domain/answers';
import { enrich, lookup } from '../domain/dictionary';
import type { Enrichment } from '../domain/dictionary';
import { studyStamp } from '../domain/dates';
import { matchBox } from '../domain/library';
import type { BoxFilter, BoxMode } from '../domain/library';
import { emptyEntry } from '../domain/model';
import { phoneticsFor } from '../domain/phonetics';
import type { Data, Entry } from '../domain/model';
import { deleteEntries, deleteEntry, saveEntry } from '../domain/vocabulary';
import { BoxOptions, Transfer } from './BulkTransfer';
import type { TransferView } from './BulkTransfer';
import { useConfirmation } from './Confirmation';
import { EntryExamples } from './EntryExamples';
import { AudioButton, Empty, SectionHeader } from './shared';
import type { Commit, Speak } from './shared';

type VocabularyProps = {
  data: Data; commit: Commit; speak: Speak; editId: string | null; setEditId: (id: string | null) => void; busy: boolean; findWord?: () => void;
  transfer: TransferView | null; setTransfer: (value: TransferView | null) => void;
};

export function Vocabulary({ data, commit, speak, editId, setEditId, busy, transfer, setTransfer, findWord }: VocabularyProps) {
  const confirm = useConfirmation();
  const language = data.settings.language;
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [focusExamples, setFocusExamples] = useState(false);
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState('');
  const [box, setBox] = useState<BoxFilter>('');
  const [mode, setMode] = useState<BoxMode>('any');
  const [sort, setSort] = useState<'new' | 'alphabetical'>('new');
  const [panel, setPanel] = useState<'filters' | 'actions' | 'category'>();
  const [collectionName, setCollectionName] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [visible, setVisible] = useState(50);

  const collections = data.collections.filter((item) => item.language === language);
  const activeCategory = collections.some((item) => item.id === category) ? category : '';
  const vocab = data.entries.filter((item) => !item.archived && item.language === language);
  const tags = [...new Set(vocab.flatMap((item) => item.tags))].sort();
  const activeTag = tags.includes(tag) ? tag : '';
  const filters = Number(Boolean(activeCategory)) + Number(Boolean(activeTag)) + Number(Boolean(box));
  const boxIds = matchBox(data, box, mode);
  const term = normalize(query);
  const entries = vocab.filter((item) => (!activeCategory || item.collectionId === activeCategory)
    && (!activeTag || item.tags.includes(activeTag)) && (!boxIds || boxIds.has(item.id))
    && (!term || [item.spelling, ...item.meanings, ...item.tags, item.notes].some((value) => normalize(value).includes(term))))
    .sort((a, b) => sort === 'new' ? b.createdAt.localeCompare(a.createdAt) : a.spelling.localeCompare(b.spelling, language));
  const live = new Set(vocab.filter((entry) => selected.has(entry.id)).map((item) => item.id));
  const allSelected = entries.length > 0 && entries.every((item) => live.has(item.id));
  const clearFilters = () => { setCategory(''); setTag(''); setBox(''); setMode('any'); setVisible(50); };
  const closePanel = () => setPanel(undefined);
  const action = (run: () => void) => { closePanel(); run(); };
  const removeSelected = async () => {
    if (!live.size || !await confirm({
      title: 'Delete selected vocabulary?', message: `Remove ${live.size} selected ${live.size === 1 ? 'entry' : 'entries'} and future reviews. Past attempts stay in your history.`,
      action: 'Delete selected', danger: true,
    })) return;
    if (await commit((current) => deleteEntries(current, live, studyStamp()))) setSelected(new Set());
  };

  if (transfer) return <Transfer key={transfer.kind} view={transfer} data={data} commit={commit} close={() => setTransfer(null)} />;
  if (editId) {
    const entry = data.entries.find((item) => item.id === editId);
    const close = () => { setEditing(null); setFocusExamples(false); setEditId(null); };
    if (editId === 'new' || (entry && editing === editId)) {
      return <Editor key={editId} entry={entry} {...{ data, commit, speak, busy, focusExamples }} defaultCollection={activeCategory}
        close={entry ? () => { setEditing(null); setFocusExamples(false); } : close} />;
    }
    if (entry) return <WordDetail entry={entry} speak={speak} close={close} edit={(examples = false) => {
      setFocusExamples(examples);
      setEditing(entry.id);
    }} />;
  }
  if (!vocab.length) return <>
    <SectionHeader title="Saved" description="0 words" />
    <Empty title="Your vocabulary is empty">
      <p>Add your first word or bring in a list you already use.</p>
      {findWord && <button className="button primary saved-discovery" onClick={findWord}>Search dictionary</button>}
      <LibraryEmptyActions add={() => setEditId('new')} open={setTransfer} quiet={Boolean(findWord)} />
    </Empty>
    {!!data.entries.length && <button className="button secondary" onClick={() => setTransfer({ kind: 'export' })}><Download size={17} /> Export all languages</button>}
  </>;

  return <>
    <SectionHeader title="Saved" description={entries.length === vocab.length ? `${vocab.length} ${vocab.length === 1 ? 'word' : 'words'}` : `${entries.length} of ${vocab.length} words`}>
      <button className="button primary saved-find" onClick={findWord ?? (() => setEditId('new'))}><Plus size={19} /> {findWord ? 'Find words' : 'Add Word'}</button>
    </SectionHeader>
    <div className="vocab-controls">
      <label className="search-field"><Search size={20} /><input value={query} onChange={(event) => { setQuery(event.target.value); setVisible(50); }}
        aria-label="Search vocabulary" placeholder="Search words" /></label>
      <button className="icon-button library-filter-button" aria-label={filters ? `Filters, ${filters} active` : 'Filters'}
        aria-haspopup="dialog" aria-expanded={panel === 'filters'} onClick={() => setPanel('filters')}>
        <ListFilter size={18} /><span className="library-filter-label">Filters</span>{filters > 0 && <span className="library-filter-count" aria-hidden="true">{filters}</span>}
      </button>
      <button className="icon-button" aria-label="More vocabulary actions" aria-haspopup="dialog" aria-expanded={panel === 'actions' || panel === 'category'}
        onClick={() => setPanel('actions')}><Ellipsis size={21} /></button>
    </div>
    {panel === 'actions' && <LibraryPanel title="Vocabulary actions" close={closePanel}>
      <div className="library-menu">
        <button onClick={() => action(() => setEditId('new'))}><Plus size={19} /> Add manually</button>
        <button onClick={() => action(() => setTransfer({ kind: 'import' }))}><FileUp size={19} /> Import Words</button>
        <button onClick={() => action(() => setTransfer({ kind: 'export' }))}><Download size={19} /> Export</button>
        <button onClick={() => action(() => {
          setSelecting(!selecting);
          if (selecting) setSelected(new Set());
        })}><ListChecks size={19} /> {selecting ? 'Done selecting' : 'Select words'}</button>
        <button onClick={() => { setCollectionName(''); setPanel('category'); }}><FolderPlus size={19} /> New category</button>
      </div>
    </LibraryPanel>}
    {panel === 'filters' && <LibraryPanel title="Filters and sort" close={closePanel}>
      <div className="fields-grid">
        <label className="field">Category<select aria-label="Category" value={activeCategory} onChange={(event) => { setCategory(event.target.value); setVisible(50); }}>
          <option value="">All categories</option>{collections.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label>
        <label className="field">Tag<select aria-label="Tag" value={activeTag} onChange={(event) => { setTag(event.target.value); setVisible(50); }}>
          <option value="">All tags</option>{tags.map((item) => <option key={item} value={item}>{item}</option>)}
        </select></label>
        <BoxOptions {...{ box, mode }} setBox={(value) => { setBox(value); setVisible(50); }} setMode={(value) => { setMode(value); setVisible(50); }} />
        <label className="field">Sort by<select value={sort} onChange={(event) => {
          setSort(event.target.value === 'alphabetical' ? 'alphabetical' : 'new'); setVisible(50);
        }}><option value="new">Newest first</option><option value="alphabetical">Alphabetical</option></select></label>
      </div>
      <div className="section-line library-panel-footer">
        <button className="text-button" disabled={!filters} onClick={clearFilters}>Clear filters</button>
        <button className="button primary" onClick={closePanel}>Show {entries.length} {entries.length === 1 ? 'word' : 'words'}</button>
      </div>
    </LibraryPanel>}
    {panel === 'category' && <LibraryPanel title="New category" close={closePanel}>
      <form className="field library-category-form" onSubmit={async (event) => {
        event.preventDefault();
        const name = collectionName.trim();
        if (!name) return;
        const id = crypto.randomUUID();
        const result = await commit((current) => {
          if (current.collections.some((item) => item.language === language && item.name.toLowerCase() === name.toLowerCase())) throw new Error('That category already exists.');
          return { ...current, collections: [...current.collections, { id, language, name }] };
        });
        if (result) { closePanel(); setCollectionName(''); setCategory(id); }
      }}>
        <label className="field">Category name<input maxLength={70} value={collectionName} onChange={(event) => setCollectionName(event.target.value)} required /></label>
        <button className="button primary" disabled={busy || !collectionName.trim()}>Create</button>
      </form>
    </LibraryPanel>}
    {filters > 0 && <div className="saved-filters">
      {activeCategory && <span>{collections.find((item) => item.id === activeCategory)?.name}</span>}
      {activeTag && <span>{activeTag}</span>}
      {box && <span>{box === 'unassessed' ? 'Unassessed' : `Box ${box}`}</span>}
      <button className="text-button" onClick={clearFilters}>Clear filters</button>
    </div>}
    {selecting && <div className="panel panel-pad selection-bar">
      <div className="section-line"><p className="muted small" role="status">{live.size} selected</p>
        <button className="text-button" onClick={() => { setSelecting(false); setSelected(new Set()); }}>Done</button></div>
      <label className="checkbox"><input type="checkbox" checked={allSelected} disabled={!entries.length} onChange={() => setSelected((previous) => {
        const updated = new Set(previous);
        for (const item of entries) if (allSelected) updated.delete(item.id); else updated.add(item.id);
        return updated;
      })} /> Select all {entries.length} {entries.length === 1 ? 'result' : 'results'}</label>
      <div className="action-row">
        <button className="button secondary" disabled={!live.size || busy} onClick={() => setTransfer({ kind: 'export', selection: live })}><Download size={17} /> Export selected</button>
        <button className="button danger" disabled={!live.size || busy} onClick={() => void removeSelected()}><Trash2 size={17} /> Delete selected</button>
      </div>
    </div>}
    {entries.length ? <div className="panel vocab-list">
      {entries.slice(0, visible).map((entry) =>
        <div className="vocab-row" key={entry.id}>
          {selecting && <label className="checkbox vocab-check"><input aria-label={`Select ${entry.spelling}`} type="checkbox" checked={live.has(entry.id)} onChange={() => setSelected((previous) => {
            const updated = new Set(previous);
            if (updated.has(entry.id)) updated.delete(entry.id); else updated.add(entry.id);
            return updated;
          })} /></label>}
          <button className="vocab-open" onClick={() => setEditId(entry.id)}>
            <span className="vocab-name"><strong lang={entry.language}>{entry.stressed || entry.spelling}</strong>
              <small>{entry.meanings.slice(0, 3).join(' · ') || 'Meaning unavailable'}</small></span>
            <ChevronRight className="vocab-chevron" size={18} />
          </button>
          <AudioButton className="icon-button" aria-label={`Pronounce ${entry.spelling}`} onClick={() => speak(entry.language, entry.spelling)} />
        </div>)}
      {visible < entries.length && <button className="text-button more-entries" onClick={() => setVisible(visible + 50)}>Show more words</button>}
    </div> : <Empty title="No matching entries"><p>Try a different search or change your filters.</p>
      <button className="button secondary" onClick={() => { setQuery(''); clearFilters(); }}>Clear search and filters</button>
    </Empty>}
  </>;
}

function LibraryPanel({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="confirm-dialog library-panel" aria-label={title} onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="library-panel-content">
      <div className="section-line"><h2>{title}</h2><button className="icon-button" aria-label="Close" onClick={close}><X size={19} /></button></div>
      {children}
    </div>
  </dialog>;
}

function WordDetail({ entry, speak, close, edit }: { entry: Entry; speak: Speak; close: () => void; edit: (examples?: boolean) => void }) {
  const guide = phoneticsFor(entry);
  const grammar = [entry.partOfSpeech, entry.gender, entry.grammar, entry.aspect, entry.partner && `Aspectual partner: ${entry.partner}`].filter(Boolean).join(' · ');
  return <>
    <div className="editor-top"><button className="text-button" onClick={close}><ArrowLeft size={17} /> Saved words</button></div>
    <article className="panel panel-pad word-detail">
      <div className="section-line word-title">
        <h1 lang={entry.language}>{entry.stressed || entry.spelling}</h1>
        <button className="button secondary" onClick={() => edit()}>Edit word</button>
      </div>
      <p className="meaning">{entry.meanings.join(' · ') || 'Meaning unavailable'}</p>
      {guide && <p className="muted small">{guide.approximate ? 'Approximate phonetics' : 'Phonetics'} · {guide.text}</p>}
      {entry.ipa && <p className="muted small">IPA · {entry.ipa}</p>}
      <div className="action-row">
        <AudioButton onClick={() => speak(entry.language, entry.spelling)}>Pronounce</AudioButton>
        <AudioButton onClick={() => speak(entry.language, entry.spelling, true)}>Slow</AudioButton>
      </div>
      <EntryExamples {...{ speak }} language={entry.language} spelling={entry.spelling} examples={entry.examples} meanings={entry.meanings}
        emptyText="An example isn’t available for this word." action={!entry.examples.length
          ? <button className="text-button" onClick={() => edit(true)}>Add your own example</button> : undefined} />
      {(grammar || entry.inflections || entry.tags.length || entry.notes) &&
        <details className="word-extra"><summary>Word details</summary>
          {grammar && <p>{grammar}</p>}
          {entry.inflections && <p className="preline">{entry.inflections}</p>}
          {!!entry.tags.length && <p>Tags · {entry.tags.join(' · ')}</p>}
          {entry.notes && <p className="preline">{entry.notes}</p>}
        </details>}
    </article>
  </>;
}

export function LibraryEmptyActions({ add, open, quiet }: { add: () => void; open: (view: TransferView) => void; quiet?: boolean }) {
  return <div className="action-row library-empty-actions">
    <button className={quiet ? 'button secondary' : 'button primary'} onClick={add}><Plus size={17} /> Add Word</button>
    <button className="button secondary" onClick={() => open({ kind: 'import' })}><FileUp size={17} /> Import Words</button>
    <button className="button secondary" onClick={() => open({ kind: 'template' })}><Download size={17} /> Download Import Template</button>
  </div>;
}

const listNames = ['meanings', 'synonyms', 'alternatives', 'englishAlternatives', 'tags'] as const;
const fieldNames = [
  ['stressed', 'Stress-marked spelling'], ['partOfSpeech', 'Part of speech'],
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

function Editor({ data, entry, defaultCollection, close, commit, speak, busy, focusExamples }: {
  data: Data; entry?: Entry; defaultCollection: string; close: () => void; commit: Commit; speak: Speak; busy: boolean; focusExamples: boolean;
}) {
  const confirm = useConfirmation();
  const [draft, setDraft] = useState(() => entry ?? emptyEntry(data.settings.language, defaultCollection));
  const [lines, setLines] = useState(() => asLines(draft));
  const guide = phoneticsFor(draft);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Enrichment[]>([]);
  const [status, setStatus] = useState('');
  const [editorError, setEditorError] = useState('');
  const [searching, setSearching] = useState(false);
  const request = useRef(0);
  const exampleInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focusExamples) exampleInput.current?.scrollIntoView?.({ block: 'center' });
  }, [focusExamples]);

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
    <div className="editor-top"><button className="text-button" onClick={close}><ArrowLeft size={17} /> {entry ? 'Word' : 'Vocabulary'}</button></div>
    <SectionHeader title={entry ? 'Edit entry' : 'Add Word'} />
    <details className="panel panel-pad simple-disclosure">
      <summary>Look up a word</summary>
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
          {result.partOfSpeech && <span className="small muted">{result.partOfSpeech}</span>}</button>)}
      </div>}
    </details>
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
      <label className="field">Original spelling<input lang={draft.language} value={draft.spelling} maxLength={1000} required placeholder="Enter a word or phrase" onChange={(event) => setText('spelling', event.target.value)} /></label>
      <label className="field">English meanings<input value={lines.meanings} maxLength={3000} placeholder="Separate meanings with |" onChange={(event) => setLines({ ...lines, meanings: event.target.value })} /></label>
      {guide?.approximate && <p className="muted small">Approximate pronunciation · {guide.text}</p>}
      <div className="action-row editor-actions">
        <button className="button primary" disabled={busy || !draft.spelling.trim()}>Save entry</button>
        {!!draft.spelling.trim() && <AudioButton onClick={() => speak(draft.language, draft.spelling)}>Pronounce</AudioButton>}
      </div>
      <details className="editor-details"><summary>Linguistic details</summary>
        <div className="fields-grid"><label className="field">Language<select value={draft.language} disabled={Boolean(entry)} onChange={(event) => {
          const language = event.target.value;
          request.current++;
          setSearching(false);
          setMatches([]);
          setStatus('');
          setDraft((current) => ({ ...current, language, collectionId: '' }));
        }}>{data.settings.languages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
          <label className="field">Category<select aria-label="Category" value={draft.collectionId} onChange={(event) => setText('collectionId', event.target.value)}>
            <option value="">Uncollected</option>{collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
        <div className="fields-grid">
          <label className="field">Phonetics<input value={draft.phonetic} maxLength={1000} placeholder={guide?.approximate ? guide.text : 'Optional pronunciation guide'}
            aria-describedby={guide?.approximate ? 'phonetics-guide' : undefined} onChange={(event) => setText('phonetic', event.target.value)} /></label>
          <label className="field">IPA<input value={draft.ipa} maxLength={1000} placeholder="Optional IPA" onChange={(event) => setText('ipa', event.target.value)} /></label>
        </div>
        {guide?.approximate && <p className="muted small" id="phonetics-guide">Automatic guide: <strong>{guide.text}</strong>. Capitals mark known stress.</p>}
        <div className="fields-grid">{fieldNames.map(([field, label]) => <label key={field} className="field">{label}
          <input value={draft[field]} maxLength={1000} onChange={(event) => setText(field, event.target.value)} /></label>)}
          <label className="field">Difficulty<select value={draft.difficulty} onChange={(event) => setText('difficulty', event.target.value)}>
            <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label></div>
        <label className="field">Grammatical notes<textarea rows={2} value={draft.grammar} maxLength={6000} onChange={(event) => setText('grammar', event.target.value)} /></label>
        <label className="field">Inflections<textarea rows={3} value={draft.inflections} maxLength={10000} onChange={(event) => setText('inflections', event.target.value)} /></label>
        {listNames.filter((field) => field !== 'meanings').map((field) => <label className="field" key={field}>{listLabels[field]}
          <input value={lines[field]} maxLength={3000} placeholder="Separate items with |" onChange={(event) => setLines({ ...lines, [field]: event.target.value })} /></label>)}
      </details>
      <details className="editor-details" open={focusExamples || undefined}><summary>Examples and context practice</summary>
        {!lines.examples.trim() && draft.spelling.trim() && <EntryExamples language={draft.language} spelling={draft.spelling} examples={[]} speak={speak} />}
        <label className="field">Examples<textarea ref={exampleInput} rows={3} value={lines.examples} maxLength={10000}
          placeholder="Sentence | English translation" onChange={(event) => setLines({ ...lines, examples: event.target.value })} /></label>
        <label className="field">Context prompts<textarea rows={3} value={lines.contexts} maxLength={10000}
          placeholder="Prompt | Expected answer | Accepted alternative" onChange={(event) => setLines({ ...lines, contexts: event.target.value })} /></label>
        <p className="muted small">Enter one example or prompt per line. Prompts rotate during contextual review.</p>
      </details>
      <details className="editor-details"><summary>Notes and source</summary>
        <label className="field">Notes<textarea rows={2} value={draft.notes} maxLength={20000} onChange={(event) => setText('notes', event.target.value)} /></label>
        {(['name', 'url', 'license'] as const).map((field) => <label className="field" key={field}>Source {field}
          <input value={draft.source[field]} maxLength={2000} onChange={(event) => setDraft({ ...draft, source: { ...draft.source, [field]: event.target.value } })} /></label>)}
        {entry && <p className="muted small">Created {entry.createdAt.slice(0, 10)} · Updated {entry.updatedAt.slice(0, 10)}</p>}
        {entry && <button className="button danger" type="button" disabled={busy} onClick={async () => {
          if (!await confirm({ title: 'Delete this entry?', message: `Remove “${entry.spelling}” from the library. Past attempts stay in your history.`, action: 'Delete entry', danger: true })) return;
          if (await commit((current) => deleteEntry(current, entry.id, studyStamp()))) close();
        }}><Trash2 size={17} /> Delete entry</button>}
      </details>
      {editorError && <p className="inline-notice" role="alert">{editorError}</p>}
    </form>
  </>;
}
