import { BarChart3, Bookmark, ChevronDown, Layers3, RotateCcw, Search, Settings2, Zap } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { localDay } from './domain/dates';
import { dictionaryLanguage, enrichStored } from './domain/dictionary';
import type { DictionaryMatch } from './domain/dictionary';
import { defaultSettings } from './domain/model';
import type { ActivitySection, Mode } from './domain/model';
import { ActivityClock, addActivity } from './domain/study';
import type { ActivitySlice } from './domain/study';
import { appearance, configureReminder, isAndroid, openRepository, speech } from './native';
import type { Repository } from './native';
import type { TransferView } from './ui/BulkTransfer';
import { ConfirmProvider } from './ui/Confirmation';
import { Dictionary, QuickDictionary } from './ui/Dictionary';
import { DictionaryContext, useLexicon } from './ui/DictionaryContext';
import { followTheme, paintTheme } from './ui/theme';
import { Practice } from './ui/Practice';
import { Progress } from './ui/Progress';
import { Settings } from './ui/Settings';
import type { Change, Speak } from './ui/shared';
import { Vocabulary } from './ui/Vocabulary';
import './style.css';

const pages = [
  { id: 'dictionary', label: 'Dictionary', icon: Search }, { id: 'vocabulary', label: 'Saved', icon: Bookmark },
  { id: 'practice', label: 'Practice', icon: Zap }, { id: 'progress', label: 'Activity', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings2 },
] as const;
type Page = typeof pages[number]['id'];
const now = () => ({ mono: performance.now(), wall: Date.now(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone });

function message(error: unknown): string {
  return error instanceof Error ? error.message
    : error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Something went wrong.';
}

function App({ repository }: { repository: Repository }) {
  const [data, setData] = useState(repository.get);
  const [page, setPage] = useState<Page>('dictionary');
  const [mode, setMode] = useState<Mode>('production');
  const [transfer, setTransfer] = useState<TransferView | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [sessionVisible, setSessionVisible] = useState(false);
  const [day, setDay] = useState(localDay);
  const [notice, setNotice] = useState('');
  const [writes, setWrites] = useState(0);
  const [query, setQuery] = useState('');
  const [selected, select] = useState<DictionaryMatch | null>(null);
  const [lookupForm, setLookupForm] = useState<{ form: string; language: string }>();
  const [playing, setPlaying] = useState(false);
  const playback = useRef(0);
  const clock = useRef(new ActivityClock());
  const nativeActive = useRef(true);
  const dictionaryCode = dictionaryLanguage(data.settings.language);
  const { lexicon, error, retry } = useLexicon(dictionaryCode);
  const enriched = dictionaryCode === 'de' ? data.settings.germanDictionaryEnriched : data.settings.dictionaryEnriched;

  const persistTime = useCallback((slices: ActivitySlice[]) => {
    if (!slices.length) return;
    void repository.commit((current) => slices.reduce((data, row) => addActivity(data, row.day, row.section, row.seconds), current))
      .then(setData, (error: unknown) => setNotice(message(error)));
  }, [repository]);

  const commit = useCallback(async (change: Change, replace?: boolean) => {
    setWrites((count) => count + 1);
    setNotice('');
    try {
      persistTime(clock.current.flush(now()));
      const saved = await repository.commit(change, replace);
      setData(saved);
      return saved;
    } catch (error) {
      setNotice(message(error));
      return undefined;
    } finally { setWrites((count) => count - 1); }
  }, [persistTime, repository]);

  const sessionActive = sessionVisible && data.session?.status === 'active';
  const section: ActivitySection = page === 'dictionary' ? 'dictionary' : page === 'vocabulary' ? 'saved'
    : page === 'practice' && sessionActive ? 'practice' : 'other';
  useEffect(() => {
    const tracker = clock.current;
    let running = false;
    const sync = () => {
      const active = !document.hidden && nativeActive.current;
      if (active && !running) tracker.start(section, now());
      if (!active && running) persistTime(tracker.stop(now()));
      running = active;
      setDay(localDay());
    };
    const hide = () => { if (running) persistTime(tracker.stop(now())); running = false; };
    const interact = () => persistTime(tracker.interact(now()));
    const native = isAndroid ? appearance.addListener('foregroundChanged', ({ active }) => { nativeActive.current = active; sync(); }) : undefined;
    void native?.catch(() => undefined);
    sync();
    const timer = window.setInterval(() => { persistTime(tracker.flush(now())); setDay(localDay()); }, 5000);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('scroll', interact, { passive: true });
    window.addEventListener('pointerdown', interact);
    window.addEventListener('keydown', interact);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', sync);
    return () => {
      hide();
      void native?.then((handle) => handle.remove()).catch(() => undefined);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      document.removeEventListener('scroll', interact);
      window.removeEventListener('pointerdown', interact);
      window.removeEventListener('keydown', interact);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', sync);
    };
  }, [persistTime, section]);

  useLayoutEffect(() => followTheme(data.settings.theme, setNotice), [data.settings.theme]);
  useEffect(() => {
    const reminder = repository.get().settings.reminder;
    if (reminder.enabled) void configureReminder(reminder).catch((error: unknown) => setNotice(message(error)));
  }, [repository]);
  useEffect(() => {
    if (lexicon && !enriched) void repository.commit((current) => enrichStored(current, lexicon)).then(setData, (error: unknown) => setNotice(message(error)));
  }, [lexicon, repository, enriched]);

  const stop = () => {
    playback.current++;
    setPlaying(false);
    void speech.stop().catch(() => undefined);
  };
  const navigate = (next: Page) => {
    if (next === page) return;
    stop();
    setNotice('');
    setPage(next);
    window.scrollTo(0, 0);
  };
  const openTransfer = (view: TransferView) => {
    setEditId(null);
    setTransfer(view);
    navigate('vocabulary');
  };
  const browseDuringPractice = () => {
    void commit((current) => current.session && !current.session.attempt
      ? { ...current, session: { ...current.session, hintUsed: true } } : current);
    navigate('dictionary');
  };
  const speak: Speak = (language, text, slow) => {
    const request = ++playback.current;
    setNotice('');
    setPlaying(true);
    void speech.speak(language, text, data.settings.rate * (slow ? 0.65 : 1))
      .catch((error: unknown) => { if (playback.current === request) setNotice(message(error)); })
      .finally(() => { if (playback.current === request) setPlaying(false); });
  };
  const studyLanguages = [...data.settings.languages,
    ...defaultSettings().languages.filter(({ code }) => !data.settings.languages.some((item) => item.code === code))];
  const changeLanguage = (language: string) => {
    const option = studyLanguages.find((item) => item.code === language);
    if (!option || language === data.settings.language) return;
    stop();
    void commit((current) => ({
      ...current, settings: { ...current.settings, language, languages: current.settings.languages.some(({ code }) => code === language)
        ? current.settings.languages : [...current.settings.languages, option] },
    }));
    setEditId(null);
    setTransfer(null);
    select(null);
    setQuery('');
  };
  const navHidden = page === 'practice' && sessionActive;
  const language = data.settings.languages.find((item) => item.code === data.settings.language);
  return <DictionaryContext.Provider value={{
    data, lexicon, commit, inspect: (form, language) => setLookupForm({ form, language }),
    open: (match) => {
      if (match.word.language !== dictionaryCode) changeLanguage(match.word.language);
      select(match); setQuery(match.word.spelling); navigate('dictionary'); window.scrollTo(0, 0);
    },
  }}><div className={navHidden ? 'app app-session' : 'app'}>
    <header className="topbar"><div className="topbar-inner">
      <button className="wordmark" aria-label="LexiBox home" onClick={() => navigate('dictionary')}><span><Layers3 size={22} strokeWidth={2.25} /></span> LexiBox</button>
      <label className="language-control">
        <span className="language-code">{language?.code.slice(0, 2).toUpperCase()}</span>
        <select aria-label="Current study language" value={data.settings.language} onChange={(event) => changeLanguage(event.target.value)} disabled={navHidden}>
          {studyLanguages.map((item) => <option value={item.code} key={item.code}>{item.name}</option>)}
        </select><ChevronDown size={15} />
      </label>
    </div></header>
    <main className="main-content" id="main">
      {notice && <div className="inline-notice sticky-notice" role="alert">{notice}<button className="text-button" onClick={() => setNotice('')}>Dismiss</button></div>}
      {playing && <div className="audio-status" role="status">Playing synthesized speech <button className="text-button" onClick={stop}>Stop</button></div>}
      {page === 'dictionary' && <Dictionary key={data.settings.language} {...{ data, query, setQuery, selected, select, lexicon, retry, commit, speak }}
        language={dictionaryCode} languageName={language?.name ?? data.settings.language}
        loadingError={error} returnToPractice={sessionActive ? () => navigate('practice') : undefined} />}
      {(page === 'practice' || sessionVisible) && <div className="practice-page" hidden={page !== 'practice'}>
        <Practice {...{ data, day, mode, setMode, commit, speak, sessionVisible, setSessionVisible }} busy={writes > 0}
          addWord={() => navigate('dictionary')} openDictionary={browseDuringPractice} />
      </div>}
      {page === 'vocabulary' && <Vocabulary key={data.settings.language} {...{ data, commit, speak, editId, setEditId, transfer, setTransfer }}
        busy={writes > 0} findWord={dictionaryCode ? () => navigate('dictionary') : undefined} />}
      {page === 'progress' && <Progress {...{ data, day, mode }} onMode={setMode} />}
      {page === 'settings' && <Settings data={data} commit={commit} speak={speak} openTransfer={openTransfer} />}
    </main>
    {!navHidden && <nav className="bottom-nav" aria-label="Main navigation"><div className="nav-inner">
      {pages.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => { if (id === 'vocabulary') { setEditId(null); setTransfer(null); } navigate(id); }}
        aria-current={page === id ? 'page' : undefined}><span><Icon size={21} /></span>{label}</button>)}
    </div></nav>}
    {lookupForm && <QuickDictionary key={`${lookupForm.language}:${lookupForm.form}`} {...lookupForm} speak={speak} close={() => setLookupForm(undefined)} />}
  </div></DictionaryContext.Provider>;
}

paintTheme(window.matchMedia('(prefers-color-scheme: dark)').matches);
const root = createRoot(document.getElementById('root')!);
root.render(<div className="boot"><span className="brand-icon"><Layers3 /></span><p role="status">Opening LexiBox…</p></div>);
void openRepository().then((repository) => root.render(<ConfirmProvider><App repository={repository} /></ConfirmProvider>), (error: unknown) => root.render(
  <div className="boot"><span className="brand-icon"><Layers3 /></span><h1>LexiBox couldn’t open</h1>
    <p role="alert">{message(error)}</p><button className="button primary" onClick={() => location.reload()}><RotateCcw size={17} /> Try again</button></div>,
));
