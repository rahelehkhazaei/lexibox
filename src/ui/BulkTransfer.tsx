import { ArrowLeft, ChevronLeft, ChevronRight, Download, FileUp, Share2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { applyImport, classifyRows, exportCsv, fileLimit, importTemplate, previewImport } from '../domain/bulk';
import type { DuplicatePolicy, ImportCounts, ImportFormat, ImportPreview } from '../domain/bulk';
import { boxFilters, matchBox } from '../domain/library';
import type { BoxFilter, BoxMode } from '../domain/library';
import { mergeBackup } from '../domain/mergeBackup';
import { modes } from '../domain/model';
import type { Data } from '../domain/model';
import { exportBackup, restoreBackup } from '../domain/transfer';
import { configureReminder, isAndroid, pickImportFile, saveFile } from '../native';
import { useConfirmation } from './Confirmation';
import { modeName, SectionHeader } from './shared';
import type { Commit } from './shared';

export type TransferView = { kind: 'import' | 'template' | 'restore' } | { kind: 'export'; selection?: ReadonlySet<string> };

const message = (error: unknown) => error && typeof error === 'object' && 'message' in error ? String(error.message) : 'The operation could not be completed.';
const paint = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));

function DocumentChoice({ action, receive, setWorking, setError, disabled }: {
  action: string; receive: (name: string, text: string) => void; setWorking: (value: string) => void;
  setError: (message: string) => void; disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const read = async (file: File) => {
    setError('');
    setWorking('Reading file…');
    try {
      if (file.size > fileLimit) throw new Error('Choose a file up to 25 MB.');
      const bytes = await file.arrayBuffer();
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { throw new Error('Choose a UTF-8 encoded file.'); }
      receive(file.name, text);
    } catch (error) { setError(message(error)); }
    finally { setWorking(''); }
  };
  const pick = async () => {
    if (!isAndroid) { input.current?.click(); return; }
    setError('');
    setWorking('Waiting for Android’s file picker…');
    try {
      const file = await pickImportFile();
      if (!file.cancelled) receive(file.name, file.content);
    } catch (error) { setError(message(error)); }
    finally { setWorking(''); }
  };
  return <>
    <input type="file" ref={input} hidden aria-label={action} accept=".csv,.json,.txt,application/json,text/csv,text/plain" onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) void read(file);
    }} />
    <button className="button secondary" onClick={() => void pick()} disabled={disabled}><FileUp size={18} /> {action}</button>
  </>;
}

export function Transfer({ view, data, commit, close }: { view: TransferView; data: Data; commit: Commit; close: () => void }) {
  const [blocking, setBlocking] = useState(false);
  return <>
    <div className="editor-top"><button className="text-button" onClick={close} disabled={blocking}><ArrowLeft size={17} /> Vocabulary</button></div>
    {view.kind === 'import' && <ImportWords {...{ data, commit, close, setBlocking }} />}
    {view.kind === 'template' && <Templates />}
    {view.kind === 'restore' && <Restore {...{ data, commit, setBlocking }} />}
    {view.kind === 'export' && <Export data={data} selection={view.selection} />}
  </>;
}

function OperationStatus({ working, error }: { working: string; error: string }) {
  return <>
    {working && <div className="transfer-progress" role="status"><span>{working}</span><progress aria-label={working} /></div>}
    {error && <p className="inline-notice" role="alert">{error}</p>}
  </>;
}

function ImportWords({ data, commit, close, setBlocking }: { data: Data; commit: Commit; close: () => void; setBlocking: (value: boolean) => void }) {
  const [input, setInput] = useState('');
  const [preview, setPreview] = useState<ImportPreview>();
  const [policy, setPolicy] = useState<DuplicatePolicy>('skip');
  const [result, setResult] = useState<ImportCounts>();
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const rows = useMemo(() => preview ? classifyRows(data, preview) : [], [data, preview]);
  const duplicateCount = rows.filter((row) => row.duplicate).length;
  const valid = rows.filter((row) => row.entry).length;
  const pageSize = 25;

  const validate = (text: string, format: ImportFormat) => {
    setError('');
    setPreview(undefined);
    try {
      if (new Blob([text]).size > fileLimit) throw new Error('Choose input up to 25 MB.');
      const parsed = previewImport(text, format);
      if (!parsed.rows.length) throw new Error('There are no vocabulary rows to preview.');
      setPage(0);
      setPolicy('skip');
      setPreview(parsed);
    } catch (error) { setError(message(error)); }
  };
  const confirm = async () => {
    if (!preview || !valid) return;
    setWorking(`Importing ${valid} valid ${valid === 1 ? 'row' : 'rows'}…`);
    setError('');
    setBlocking(true);
    try {
      await paint();
      let summary: ImportCounts | undefined;
      const saved = await commit((current) => {
        const outcome = applyImport(current, preview, policy);
        summary = outcome.counts;
        return outcome.data;
      });
      if (saved && summary) {
        setPreview(undefined);
        setResult(summary);
      }
    } finally { setWorking(''); setBlocking(false); }
  };

  return <>
    <SectionHeader title="Import Words" description="Preview your data before adding it to the library." />
    {result ? <section className="panel panel-pad transfer-panel">
      <h2>Import complete</h2>
      <dl className="transfer-totals" role="status">{Object.entries(result).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
      <button className="button primary" onClick={close}>Done</button>
    </section> : preview ? <section className="panel panel-pad transfer-panel">
      <h2>Import preview</h2>
      <p className="muted small">{valid} valid · {duplicateCount} {duplicateCount === 1 ? 'duplicate' : 'duplicates'} · {rows.length - valid} invalid</p>
      {duplicateCount > 0 && <label className="field">Duplicate handling<select aria-label="Duplicate handling" value={policy} onChange={(event) => setPolicy(event.target.value as DuplicatePolicy)} disabled={Boolean(working)}>
        <option value="skip">Skip duplicates</option><option value="update">Update existing entries</option><option value="separate">Import as separate entries</option>
      </select></label>}
      {duplicateCount > 0 && policy === 'update' && <p className="muted small">Vocabulary fields will be updated. Existing review schedules and history will be kept.</p>}
      <ol className="record-list preview-list" aria-label="Import rows">
        {rows.slice(page * pageSize, (page + 1) * pageSize).map((row, i) => <li key={page * pageSize + i}>
          <div><strong>{row.entry ? <span lang={row.entry.language ?? data.settings.language}>{row.entry.spelling}</span> : 'Invalid entry'}</strong>
            <p>{row.entry ? row.entry.meanings.join(' · ') : row.error}</p>
            {row.entry && (row.entry.category || row.entry.tags?.length) ? <p>{[row.entry.category, ...row.entry.tags ?? []].filter(Boolean).join(' · ')}</p> : null}
          </div>
          <span className={row.error ? 'preview-error' : ''}>Row {row.line}{row.duplicate ? ' · Duplicate' : ''}</span>
        </li>)}
      </ol>
      {rows.length > pageSize && <div className="section-line">
        <button className="icon-button" aria-label="Previous preview page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={18} /></button>
        <span className="muted small">{page * pageSize + 1}–{Math.min((page + 1) * pageSize, rows.length)} of {rows.length}</span>
        <button className="icon-button" aria-label="Next preview page" disabled={(page + 1) * pageSize >= rows.length} onClick={() => setPage(page + 1)}><ChevronRight size={18} /></button>
      </div>}
      <OperationStatus {...{ working, error }} />
      <div className="action-row"><button className="button secondary" disabled={Boolean(working)} onClick={() => setPreview(undefined)}>Cancel import</button>
        <button className="button primary" disabled={!valid || Boolean(working)} onClick={() => void confirm()}>Confirm import</button></div>
    </section> : <section className="panel panel-pad transfer-panel">
      <h2>Choose how to import</h2>
      <div><DocumentChoice action="Choose CSV or JSON file" receive={(name, text) => {
        const format = name.toLowerCase().endsWith('.csv') ? 'csv' : name.toLowerCase().endsWith('.json') ? 'json' : 'paste';
        validate(text, format);
      }} {...{ setWorking, setError }} disabled={Boolean(working)} /></div>
      <label className="field">Paste structured text<textarea rows={6} value={input} placeholder={'книга\tbook\nокно\twindow'} onChange={(event) => setInput(event.target.value)} /></label>
      <p className="muted small">Paste CSV, JSON, or one word and meaning per line separated by a tab or a pipe.</p>
      <div><button className="button primary" disabled={!input.trim() || Boolean(working)} onClick={() => validate(input, 'paste')}>Preview pasted words</button></div>
      <OperationStatus {...{ working, error }} />
    </section>}
  </>;
}

function Templates() {
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const download = async (format: 'csv' | 'json') => {
    setWorking('Preparing template…');
    setError('');
    setSaved(false);
    try { setSaved(await saveFile(`lexibox-import-template.${format}`, importTemplate(format), format === 'csv' ? 'text/csv' : 'application/json')); }
    catch (error) { setError(message(error)); }
    finally { setWorking(''); }
  };
  return <>
    <SectionHeader title="Download Import Template" />
    <section className="panel panel-pad transfer-panel">
      <p>Fill in the spelling and English meaning. Add the optional fields you want to study.</p>
      <div className="action-row">
        <button className="button secondary" onClick={() => void download('csv')} disabled={Boolean(working)}><Download size={17} /> CSV template</button>
        <button className="button secondary" onClick={() => void download('json')} disabled={Boolean(working)}><Download size={17} /> JSON template</button>
      </div>
      {saved && <p className="muted small" role="status">Template saved.</p>}
      <OperationStatus {...{ working, error }} />
    </section>
  </>;
}

function Restore({ data, commit, setBlocking }: { data: Data; commit: Commit; setBlocking: (value: boolean) => void }) {
  const confirm = useConfirmation();
  const [backup, setBackup] = useState<Data>();
  const [strategy, setStrategy] = useState<'merge' | 'replace'>('merge');
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const restore = async () => {
    if (!backup) return;
    const replace = strategy === 'replace';
    if (replace && !await confirm({
      title: 'Replace your library?',
      message: `This will replace ${data.entries.length} local entries, review history, settings, and the saved session with the selected backup.`,
      action: 'Replace data', danger: true,
    })) return;
    setBlocking(true);
    setWorking('Restoring vocabulary and learning data…');
    setError('');
    try {
      await paint();
      const saved = await commit((current) => replace ? backup : mergeBackup(current, backup), replace);
      if (!saved) return;
      setBackup(undefined);
      setResult(replace ? 'Backup restored.' : 'Backup merged.');
      if (replace && isAndroid) {
        try {
          const enabled = await configureReminder(saved.settings.reminder);
          if (saved.settings.reminder.enabled && !enabled) setResult('Backup restored. Android notification permission is needed to resume reminders.');
        } catch { setResult('Backup restored. Android could not update your reminder. Check Settings.'); }
      }
    } finally { setWorking(''); setBlocking(false); }
  };
  return <>
    <SectionHeader title="Restore Backup" />
    <section className="panel panel-pad transfer-panel">
      {result && <p role="status">{result}</p>}
      {backup ? <>
        <h2>Validated backup</h2><p>{backup.entries.length} entries · {backup.history.filter((event) => event.kind === 'attempt').length} recorded attempts</p>
        <label className="field">Restore method<select aria-label="Restore method" value={strategy} onChange={(event) => setStrategy(event.target.value as typeof strategy)} disabled={Boolean(working)}>
          <option value="merge">Merge with existing vocabulary</option><option value="replace">Replace vocabulary and learning data</option>
        </select></label>
        <p className="muted small">{strategy === 'merge' ? 'Keep local settings and resume your saved session. Matching entries and reviews use the most recent records.'
          : 'Replace your vocabulary, review history, settings, and saved session. You’ll be asked to confirm.'}</p>
        <div className="action-row"><button className="button secondary" disabled={Boolean(working)} onClick={() => setBackup(undefined)}>Cancel restore</button>
          <button className="button primary" onClick={() => void restore()} disabled={Boolean(working)}>Restore backup</button></div>
      </> : <div><DocumentChoice action="Choose backup JSON" receive={(_name, text) => {
        setResult('');
        try { setBackup(restoreBackup(text)); setStrategy('merge'); }
        catch (error) { setError(message(error)); }
      }} {...{ setWorking, setError }} disabled={Boolean(working)} /></div>}
      <OperationStatus {...{ working, error }} />
    </section>
  </>;
}

export function BoxOptions({ box, setBox, mode, setMode }: {
  box: BoxFilter; setBox: (value: BoxFilter) => void; mode: BoxMode; setMode: (value: BoxMode) => void;
}) {
  return <>
    <label className="field">Leitner box<select aria-label="Leitner box" value={box} onChange={(event) => setBox(event.target.value as BoxFilter)}>
      <option value="">All boxes</option>{boxFilters.map((item) => <option key={item} value={item}>{item === 'unassessed' ? 'Unassessed' : `Box ${item}`}</option>)}
    </select></label>
    {box && <label className="field">Box training mode<select aria-label="Box training mode" value={mode} onChange={(event) => setMode(event.target.value as BoxMode)}>
      <option value="any">Any mode</option>{modes.map((item) => <option key={item} value={item}>{modeName(item, 'study language')}</option>)}
    </select></label>}
  </>;
}

function Export({ data, selection }: { data: Data; selection?: ReadonlySet<string> }) {
  const [scope, setScope] = useState(selection?.size ? 'selected' : 'all');
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState('');
  const [box, setBox] = useState<BoxFilter>('');
  const [mode, setMode] = useState<BoxMode>('any');
  const [format, setFormat] = useState<'csv' | 'json'>('csv');
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const tags = [...new Set(data.entries.flatMap((entry) => entry.tags))].sort();
  const boxes = scope === 'box' ? matchBox(data, box, mode) : undefined;
  const entries = scope === 'all' ? data.entries : data.entries.filter((entry) => {
    if (scope === 'selected') return selection?.has(entry.id);
    if (scope === 'category') return category && entry.collectionId === category;
    if (scope === 'tag') return tag && entry.tags.includes(tag);
    return boxes?.has(entry.id);
  });
  const enabled = entries.length || (scope === 'all' && format === 'json');
  const exportFile = async (share: boolean) => {
    setWorking('Preparing export…');
    setError('');
    setResult('');
    try {
      await paint();
      const content = format === 'csv' ? exportCsv(data, entries)
        : exportBackup(data, scope === 'all' ? undefined : new Set(entries.map((entry) => entry.id)));
      const filename = format === 'csv' ? 'lexibox-vocabulary.csv' : 'lexibox-backup.json';
      if (await saveFile(filename, content, format === 'csv' ? 'text/csv' : 'application/json', share)) {
        setResult(share ? 'Export ready to share.' : 'Export saved.');
      }
    } catch (error) { setError(message(error)); }
    finally { setWorking(''); }
  };

  return <>
    <SectionHeader title="Export Vocabulary" />
    <section className="panel panel-pad transfer-panel">
      <label className="field">Export scope<select aria-label="Export scope" value={scope} onChange={(event) => setScope(event.target.value)}>
        <option value="all">All words</option>{Boolean(selection?.size) && <option value="selected">Selected words</option>}
        <option value="category">By category</option><option value="tag">By tag</option><option value="box">By Leitner box</option>
      </select></label>
      {scope === 'category' && <label className="field">Category<select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">Choose a category</option>{data.collections.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.language})</option>)}
      </select></label>}
      {scope === 'tag' && <label className="field">Tag<select aria-label="Tag" value={tag} onChange={(event) => setTag(event.target.value)}>
        <option value="">Choose a tag</option>{tags.map((item) => <option key={item} value={item}>{item}</option>)}
      </select></label>}
      {scope === 'box' && <BoxOptions {...{ box, setBox, mode, setMode }} />}
      <label className="field">File format<select aria-label="File format" value={format} onChange={(event) => setFormat(event.target.value as typeof format)}>
        <option value="csv">CSV · vocabulary</option><option value="json">JSON · vocabulary and learning data</option>
      </select></label>
      <p className="muted small" role="status">{entries.length} {entries.length === 1 ? 'entry' : 'entries'} to export</p>
      {format === 'json' && scope !== 'all' && <p className="muted small">Includes the matching entries and their review history. Daily study time and the saved session are included in an all-word backup.</p>}
      <div className="action-row">
        <button className="button primary" disabled={!enabled || Boolean(working)} onClick={() => void exportFile(false)}><Download size={17} /> Save file</button>
        {isAndroid && <button className="button secondary" disabled={!enabled || Boolean(working)} onClick={() => void exportFile(true)}><Share2 size={17} /> Share file</button>}
      </div>
      {result && <p className="muted small" role="status">{result}</p>}
      <OperationStatus {...{ working, error }} />
    </section>
  </>;
}
