import { Bell, BookOpen, Download, FileUp, Globe2, Palette, Shield, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Data, Settings as Preferences } from '../domain/model';
import { configureReminder, isAndroid, speech } from '../native';
import type { TransferView } from './BulkTransfer';
import { AudioButton, LanguageSelect, SectionHeader } from './shared';
import type { Commit, Speak } from './shared';

export function Settings({ data, commit, speak, openTransfer }: { data: Data; commit: Commit; speak: Speak; openTransfer: (view: TransferView) => void }) {
  const settings = data.settings;
  const language = settings.language;
  const name = settings.languages.find((item) => item.code === language)?.name ?? language;
  const sample = data.entries.find((entry) => entry.language === language && !entry.archived)?.spelling
    ?? ({ de: 'Guten Morgen!', ru: 'Здра́вствуйте!' } as Record<string, string>)[language.split('-')[0]];
  const [voice, setVoice] = useState('');
  const [message, setMessage] = useState('');
  const [reminderBusy, setReminderBusy] = useState(false);
  const [newLanguage, setNewLanguage] = useState(false);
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

  return <>
    <SectionHeader title="Settings" />
    {message && <p className="inline-notice sticky-notice" role="status">{message}</p>}
    <section className="panel panel-pad settings-panel">
      <div className="settings-title"><span className="tile-icon"><Palette size={21} /></span><h2>Appearance</h2></div>
      <div className="chips">{([['light', 'Light'], ['dark', 'Dark'], ['system', 'System default']] as const).map(([theme, title]) =>
        <button key={theme} className="chip capitalize" aria-pressed={settings.theme === theme} onClick={() => void update({ theme })}>{title}</button>)}</div>
    </section>
    <section className="panel panel-pad settings-panel">
      <div className="settings-title"><span className="tile-icon"><Volume2 size={21} /></span><div><h2>Pronunciation</h2><p>{isAndroid ? voice || 'Checking Android voices…' : 'Android text-to-speech is available in the APK.'}</p></div></div>
      <div className="action-row">
        <AudioButton disabled={!isAndroid || !sample} onClick={() => { if (sample) speak(language, sample); }}>Test voice</AudioButton>
        <button className="button secondary" disabled={!isAndroid} onClick={() => void speech.install().catch((error: Error) => setVoice(error.message))}>Install Android voices</button>
      </div>
      <details className="word-extra"><summary>Voice options</summary>
        <label className="field range-field">Speech rate <output>{settings.rate.toFixed(2)}×</output>
          <input aria-label="Speech rate" type="range" min="0.5" max="1.5" step="0.05" value={settings.rate} onChange={(event) => void update({ rate: Number(event.target.value) })} /></label>
        <label className="checkbox"><input type="checkbox" checked={settings.autoplay} onChange={(event) => void update({ autoplay: event.target.checked })} /> Pronounce automatically after answering</label>
      <p className="muted small">LexiBox uses synthetic speech. In Android Settings, search for Text-to-speech output, choose your engine and install voice data for {name}.</p>
      </details>
    </section>
    <details className="panel panel-pad settings-disclosure">
      <summary><Globe2 size={19} /> Study preferences</summary>
      <div className="fields-grid">
        <label className="field">Study language<LanguageSelect data={data} onChange={(value) => void update({ language: value })} /></label>
        <label className="field">Example difficulty<select aria-label="Example difficulty" value={settings.proficiency ?? 'auto'}
          onChange={(event) => void update({ proficiency: event.target.value as Preferences['proficiency'] })}>
          <option value="auto">Adaptive</option>{['A0','A1','A2','B1','B2','C1','C2'].map((level) => <option key={level}>{level}</option>)}
        </select></label>
      </div>
      <label className="checkbox"><input type="checkbox" checked={settings.exampleHighlights !== false}
        onChange={(event) => void update({ exampleHighlights: event.target.checked })} /> Highlight familiar words in examples</label>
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
    </details>
    <details className="panel panel-pad settings-disclosure">
      <summary><Bell size={19} /> Daily reminder</summary>
      <label className="checkbox"><input type="checkbox" disabled={!isAndroid || reminderBusy} checked={settings.reminder.enabled}
        onChange={(event) => void reminder({ ...settings.reminder, enabled: event.target.checked }, true)} /> Remind me to review</label>
      <label className="field time-field">Time<input type="time" value={settings.reminder.time} disabled={!isAndroid || reminderBusy}
        onChange={(event) => { if (event.target.value) void reminder({ ...settings.reminder, time: event.target.value }); }} /></label>
    </details>
    <details className="panel panel-pad settings-disclosure">
      <summary><Shield size={19} /> Data and backups</summary>
      <div className="action-row">
        <button className="button secondary" onClick={() => openTransfer({ kind: 'import' })}><FileUp size={17} /> Import Words</button>
        <button className="button secondary" onClick={() => openTransfer({ kind: 'export' })}><Download size={17} /> Export vocabulary or backup</button>
        <button className="button secondary" onClick={() => openTransfer({ kind: 'restore' })}><FileUp size={17} /> Restore backup</button>
        <button className="button secondary" onClick={() => openTransfer({ kind: 'template' })}><Download size={17} /> Download Import Template</button>
      </div>
    </details>
    <details className="panel panel-pad settings-disclosure">
      <summary><BookOpen size={19} /> Credits and licenses</summary>
      <ul className="credits-list">
        <li>Russian translations and grammar by <a href="https://en.openrussian.org" target="_blank" rel="noreferrer">OpenRussian and contributors</a> (CC BY-SA 4.0).</li>
        <li>German translations and grammar from <a href="https://freedict.org/dictionaries/" target="_blank" rel="noreferrer">FreeDict and Ding</a> (GPLv3 and AGPLv3).</li>
        <li>German word forms from <a href="https://github.com/unimorph/deu" target="_blank" rel="noreferrer">UniMorph and Wiktionary</a> (CC BY-SA 3.0). IPA from <a href="https://github.com/devio-at/german-ipa-dict" target="_blank" rel="noreferrer">German IPA Dict and Wiktionary</a> (CC BY-SA).</li>
        <li>Community example sentences by <a href="https://tatoeba.org" target="_blank" rel="noreferrer">Tatoeba contributors</a> (CC BY 2.0 FR).</li>
      </ul>
      <div className="action-row">
        <a href={`${import.meta.env.BASE_URL}dictionary/NOTICE.txt`} target="_blank" rel="noreferrer">Russian dictionary notice</a>
        <a href={`${import.meta.env.BASE_URL}dictionary/NOTICE-GERMAN.txt`} target="_blank" rel="noreferrer">German dictionary notice and licenses</a>
        <a href={`${import.meta.env.BASE_URL}dictionary/NOTICE-TATOEBA.txt`} target="_blank" rel="noreferrer">Sentence corpus notice</a>
      </div>
    </details>
  </>;
}
