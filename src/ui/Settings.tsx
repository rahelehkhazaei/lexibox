import { Bell, Download, FileUp, Globe2, Palette, Shield, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { exportBackup, exportCsv, exportVocabulary, importVocabulary, restoreBackup } from '../domain/transfer';
import type { Data, Settings as Preferences } from '../domain/model';
import { configureReminder, isAndroid, saveFile, speech } from '../native';
import { AudioButton, LanguageSelect, SectionHeader } from './shared';
import type { Commit, Speak } from './shared';

function Minutes({ value, label, onChange }: { value: number; label: string; onChange: (value: number) => void }) {
  return <label className="field">{label}
    <input key={value} type="number" min={1} max={1440} inputMode="numeric" defaultValue={value} onBlur={(event) => {
      const proposed = event.target.valueAsNumber;
      if (Number.isInteger(proposed) && proposed >= 1 && proposed <= 1440 && proposed !== value) onChange(proposed);
      else event.target.value = String(value);
    }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
  </label>;
}

export function Settings({ data, commit, speak }: { data: Data; commit: Commit; speak: Speak }) {
  const settings = data.settings;
  const language = settings.language;
  const name = settings.languages.find((item) => item.code === language)?.name ?? language;
  const [voice, setVoice] = useState('');
  const [message, setMessage] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [newLanguage, setNewLanguage] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileKind = useRef<'vocabulary' | 'backup'>('vocabulary');
  const update = (patch: Partial<Preferences>) => commit((current) => ({ ...current, settings: { ...current.settings, ...patch } }));

  useEffect(() => {
    let alive = true;
    const check = () => {
      if (!isAndroid || document.hidden) return;
      void speech.status(language).then(({ availability }) => {
        if (alive) setVoice(availability === 'offline' ? 'Offline voice installed.' : availability === 'network'
          ? 'A network voice is available. Download an offline voice for practice without a connection.' : 'No matching voice installed.');
      }, (error: Error) => { if (alive) setVoice(error.message); });
    };
    check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [language]);

  const reminder = async (value: Preferences['reminder'], request = false) => {
    setReminderBusy(true);
    setMessage('');
    try {
      const enabled = await configureReminder(value, request);
      const saved = await update({ reminder: { ...value, enabled } });
      if (saved && value.enabled && !enabled) setMessage('Allow notifications for LexiBox in Android settings, then enable the reminder.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The reminder could not be updated.');
    } finally { setReminderBusy(false); }
  };

  const exportFile = async (kind: 'backup' | 'json' | 'csv') => {
    setTransferBusy(true);
    setMessage('');
    try {
      const content = kind === 'backup' ? exportBackup(data) : kind === 'csv' ? exportCsv(data) : exportVocabulary(data);
      const filename = `lexibox-${kind === 'backup' ? 'backup' : 'vocabulary'}.${kind === 'csv' ? 'csv' : 'json'}`;
      if (await saveFile(filename, content, kind === 'csv' ? 'text/csv' : 'application/json')) setMessage('Export saved.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The export could not be saved.'); }
    finally { setTransferBusy(false); }
  };

  const importFile = async (file: File, kind: 'vocabulary' | 'backup') => {
    setTransferBusy(true);
    setMessage('');
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error('Choose a file smaller than 25 MB.');
      const text = await file.text();
      if (kind === 'backup') {
        const restored = restoreBackup(text);
        if (!window.confirm('Replace all local entries, review history, settings and the saved session with this backup?')) return;
        const saved = await commit(() => restored);
        if (saved) {
          const enabled = await configureReminder(saved.settings.reminder);
          if (saved.settings.reminder.enabled !== enabled && isAndroid) {
            await update({ reminder: { ...saved.settings.reminder, enabled } });
            setMessage('Backup restored. Enable the daily reminder after allowing Android notifications.');
          } else setMessage('Backup restored.');
        }
      } else {
        const type = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv' ? 'csv' : 'json';
        let outcome: ReturnType<typeof importVocabulary> | undefined;
        const saved = await commit((current) => {
          outcome = importVocabulary(current, text, type);
          return outcome.data;
        });
        if (saved && outcome) setMessage(`${outcome.added} added · ${outcome.duplicates} duplicates skipped.`);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'This file could not be imported.'); }
    finally { setTransferBusy(false); }
  };

  return <>
    <SectionHeader title="Settings" />
    {message && <p className="inline-notice sticky-notice" role="status">{message}</p>}
    <section className="panel panel-pad settings-panel">
      <div className="settings-title"><span className="tile-icon"><Palette size={21} /></span><div><h2>Appearance</h2><p>Choose your display theme.</p></div></div>
      <div className="chips">{(['light', 'dark', 'system'] as const).map((theme) =>
        <button key={theme} className="chip capitalize" aria-pressed={settings.theme === theme} onClick={() => void update({ theme })}>{theme}</button>)}</div>
    </section>
    <section className="panel panel-pad settings-panel">
      <div className="settings-title"><span className="tile-icon mint"><Globe2 size={21} /></span><div><h2>Study preferences</h2><p>Choose a language and your daily study time.</p></div></div>
      <div className="fields-grid"><label className="field">Study language<LanguageSelect data={data} onChange={(value) => void update({ language: value })} /></label>
        <Minutes value={settings.allowances[language] ?? 8} label={`${name} allowance (minutes)`} onChange={(value) => void commit((current) => ({
          ...current, settings: { ...current.settings, allowances: { ...current.settings.allowances, [language]: value } },
        }))} />
        <Minutes value={settings.dailyMinutes} label="Overall daily limit (minutes)" onChange={(dailyMinutes) => void update({ dailyMinutes })} /></div>
      <div className="setting-checkbox"><label className="checkbox"><input type="checkbox" checked={settings.strictYo} onChange={(event) => void update({ strictYo: event.target.checked })} /> Require ё when appropriate</label><p>Apply strict е/ё spelling to Russian answers.</p></div>
      <details open={newLanguage} onToggle={(event) => setNewLanguage(event.currentTarget.open)}>
        <summary>Add a study language</summary>
        <form className="new-language" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const input = String(fields.get('code')).trim();
          const label = String(fields.get('name')).trim();
          void commit((current) => {
            if (!label || !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/iu.test(input)) throw new Error('Enter a language name and a valid tag such as fr or de-AT.');
            let code: string;
            try { [code] = Intl.getCanonicalLocales(input); } catch { throw new Error('Enter a valid BCP 47 language tag.'); }
            if (current.settings.languages.some((item) => item.code === code)) throw new Error('That language is already available.');
            return { ...current, settings: { ...current.settings, language: code, languages: [...current.settings.languages, { code, name: label }] } };
          }).then((saved) => { if (saved) setNewLanguage(false); });
        }}><label className="field">Language name<input name="name" required maxLength={70} placeholder="French" /></label>
          <label className="field">Language tag<input name="code" required maxLength={35} placeholder="fr" /></label>
          <button className="button secondary">Add language</button></form>
      </details>
    </section>
    <section className="panel panel-pad settings-panel">
      <div className="settings-title"><span className="tile-icon"><Volume2 size={21} /></span><div><h2>Pronunciation</h2><p>{isAndroid ? voice || 'Checking Android voices…' : 'Android text-to-speech is available in the APK.'}</p></div></div>
      <label className="field range-field">Speech rate <output>{settings.rate.toFixed(2)}×</output>
        <input aria-label="Speech rate" type="range" min="0.5" max="1.5" step="0.05" value={settings.rate} onChange={(event) => void update({ rate: Number(event.target.value) })} /></label>
      <label className="checkbox"><input type="checkbox" checked={settings.autoplay} onChange={(event) => void update({ autoplay: event.target.checked })} /> Pronounce automatically after answering</label>
      <div className="action-row">
        <AudioButton disabled={!isAndroid || !data.entries.some((entry) => entry.language === language)} onClick={() => {
          const example = data.entries.find((entry) => entry.language === language);
          if (example) speak(language, example.spelling);
        }}>Test voice</AudioButton>
        <button className="button secondary" disabled={!isAndroid} onClick={() => void speech.install().catch((error: Error) => setVoice(error.message))}>Install Android voices</button>
      </div>
      <p className="muted small">LexiBox uses synthetic speech. In Android Settings, search for Text-to-speech output, choose your engine and install voice data for {name}.</p>
    </section>
    <section className="panel panel-pad settings-panel">
      <div className="settings-title"><span className="tile-icon mint"><Bell size={21} /></span><div><h2>Daily reminder</h2><p>Android may delay delivery to save battery.</p></div></div>
      <label className="checkbox"><input type="checkbox" disabled={!isAndroid || reminderBusy} checked={settings.reminder.enabled}
        onChange={(event) => void reminder({ ...settings.reminder, enabled: event.target.checked }, true)} /> Remind me to review</label>
      <label className="field time-field">Time<input type="time" value={settings.reminder.time} disabled={!isAndroid || reminderBusy}
        onChange={(event) => { if (event.target.value) void reminder({ ...settings.reminder, time: event.target.value }); }} /></label>
    </section>
    <section className="panel panel-pad settings-panel">
      <div className="settings-title"><span className="tile-icon"><Shield size={21} /></span><div><h2>Data and backups</h2><p>Export your vocabulary or save your full study history.</p></div></div>
      <input ref={inputRef} type="file" accept=".json,.csv,application/json,text/csv,text/plain" hidden onChange={(event) => {
        const file = event.target.files?.[0];
        event.currentTarget.value = '';
        if (file) void importFile(file, fileKind.current);
      }} />
      <div className="action-row">
        <button className="button secondary" disabled={transferBusy} onClick={() => { fileKind.current = 'vocabulary'; inputRef.current?.click(); }}><FileUp size={17} /> Import vocabulary</button>
        <button className="button secondary" disabled={transferBusy} onClick={() => void exportFile('json')}><Download size={17} /> Export JSON</button>
        <button className="button secondary" disabled={transferBusy} onClick={() => void exportFile('csv')}><Download size={17} /> Export CSV</button>
        <button className="button secondary" disabled={transferBusy} onClick={() => void exportFile('backup')}><Download size={17} /> Full backup</button>
        <button className="button secondary" disabled={transferBusy} onClick={() => { fileKind.current = 'backup'; inputRef.current?.click(); }}><FileUp size={17} /> Restore backup</button>
      </div>
      <p className="muted small">OpenRussian and contributors provide the adapted offline Russian dictionary under CC BY-SA 4.0.</p>
    </section>
  </>;
}
