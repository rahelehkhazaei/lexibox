import { BarChart3, BookOpenText, ChevronDown, House, Layers3, RotateCcw, Settings2, Zap } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { localDay, studyStamp } from './domain/dates';
import type { Mode } from './domain/model';
import { candidates, startSession } from './domain/session';
import { addStudyTime, allowance } from './domain/study';
import { configureReminder, openRepository, speech } from './native';
import type { Repository } from './native';
import type { TransferView } from './ui/BulkTransfer';
import { ConfirmProvider } from './ui/Confirmation';
import { followTheme, paintTheme } from './ui/theme';
import { Practice } from './ui/Practice';
import { Progress } from './ui/Progress';
import { Settings } from './ui/Settings';
import type { Change, Speak } from './ui/shared';
import { Today } from './ui/Today';
import { Vocabulary } from './ui/Vocabulary';
import './style.css';

const pages = [
  { id: 'today', label: 'Today', icon: House }, { id: 'practice', label: 'Practice', icon: Zap },
  { id: 'vocabulary', label: 'Vocabulary', icon: BookOpenText }, { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings2 },
] as const;
type Page = typeof pages[number]['id'];

function message(error: unknown): string {
  return error instanceof Error ? error.message
    : error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Something went wrong.';
}

function App({ repository }: { repository: Repository }) {
  const [data, setData] = useState(repository.get);
  const [page, setPage] = useState<Page>('today');
  const [mode, setMode] = useState<Mode>('production');
  const [transfer, setTransfer] = useState<TransferView | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [sessionVisible, setSessionVisible] = useState(false);
  const [day, setDay] = useState(localDay);
  const [notice, setNotice] = useState('');
  const [writes, setWrites] = useState(0);
  const activeClock = useRef<{ since: number; lastActivity: number; visible: boolean }>({ since: Date.now(), lastActivity: Date.now(), visible: false });
  const flushStudy = useCallback((at = Date.now()) => {
    const clock = activeClock.current;
    const session = repository.get().session;
    const activeUntil = Math.min(at, clock.lastActivity + 60_000);
    const seconds = Math.floor((activeUntil - clock.since) / 1000);
    if (!clock.visible || !session || session.status !== 'active' || seconds <= 0) {
      if (!clock.visible || at >= clock.lastActivity + 60_000 || at < clock.since) clock.since = at;
      return Promise.resolve();
    }
    const start = clock.since;
    clock.since += seconds * 1000;
    return repository.commit((current) => {
      if (current.session?.id !== session.id || current.session.status !== 'active') return current;
      const language = session.config.language;
      const from = studyStamp(new Date(start));
      const to = studyStamp(new Date(start + seconds * 1000 - 1), from.zone);
      if (from.day === to.day) return addStudyTime(current, from, language, seconds);
      let left = 0;
      let right = seconds;
      while (right - left > 1) {
        const mid = Math.floor((left + right) / 2);
        if (localDay(new Date(start + mid * 1000), from.zone) === from.day) left = mid;
        else right = mid;
      }
      return addStudyTime(addStudyTime(current, from, language, right), to, language, seconds - right);
    }).then(setData, (error: unknown) => setNotice(message(error)));
  }, [repository]);

  const commit = useCallback(async (change: Change, replace?: boolean) => {
    setWrites((count) => count + 1);
    setNotice('');
    try {
      await flushStudy();
      const saved = await repository.commit(change, replace);
      setData(saved);
      return saved;
    } catch (error) {
      setNotice(message(error));
      return undefined;
    } finally { setWrites((count) => count - 1); }
  }, [flushStudy, repository]);

  const inPractice = page === 'practice' && sessionVisible && data.session?.status === 'active';
  useEffect(() => {
    const clock = activeClock.current;
    const activity = () => {
      const now = Date.now();
      if (now - clock.lastActivity >= 60_000) {
        void flushStudy(now);
        clock.since = now;
      }
      clock.lastActivity = now;
    };
    const syncVisibility = () => {
      void flushStudy();
      clock.visible = Boolean(inPractice) && !document.hidden;
      clock.since = Date.now();
      clock.lastActivity = clock.since;
      setDay(localDay());
    };
    const hidden = () => {
      void flushStudy();
      clock.visible = false;
    };
    syncVisibility();
    const timer = window.setInterval(() => { setDay(localDay()); void flushStudy(); }, 5000);
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    window.addEventListener('pagehide', hidden);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      hidden();
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
      window.removeEventListener('pagehide', hidden);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, [flushStudy, inPractice]);

  useLayoutEffect(() => followTheme(data.settings.theme, setNotice), [data.settings.theme]);

  useEffect(() => {
    const reminder = repository.get().settings.reminder;
    if (reminder.enabled) void configureReminder(reminder).catch((error: unknown) => setNotice(message(error)));
  }, [repository]);

  const navigate = (next: Page) => {
    if (next !== page) {
      if (page === 'practice') { setSessionVisible(false); void speech.stop(); }
      setPage(next);
      setNotice('');
      window.scrollTo(0, 0);
    }
  };
  const openTransfer = (view: TransferView) => {
    setEditId(null);
    setTransfer(view);
    navigate('vocabulary');
  };
  const speak: Speak = (language, text, slow) => {
    setNotice('');
    void speech.speak(language, text, data.settings.rate * (slow ? 0.65 : 1)).catch((error: unknown) => setNotice(message(error)));
  };
  const resume = async () => {
    const saved = await commit((current) => current.session?.status === 'paused'
      ? { ...current, session: { ...current.session, status: 'active' } } : current);
    if (saved?.session) { navigate('practice'); setSessionVisible(true); }
  };
  const begin = async () => {
    const config = { mode, language: data.settings.language, scope: 'due' as const, collectionId: '', shuffle: false };
    const saved = await commit((current) => {
      const stamp = studyStamp();
      if (!allowance(current, stamp.day, config.language).remaining || !candidates(current, config, stamp.day).length) return current;
      return startSession(current, config, stamp);
    });
    if (saved?.session?.status === 'active') { navigate('practice'); setSessionVisible(true); }
  };
  const changeLanguage = (language: string) => {
    void commit((current) => ({ ...current, settings: { ...current.settings, language } }));
    setEditId(null);
    setTransfer(null);
  };
  const navHidden = page === 'practice' && sessionVisible && data.session?.status !== 'complete';
  const language = data.settings.languages.find((item) => item.code === data.settings.language);
  return <div className={navHidden ? 'app app-session' : 'app'}>
    <header className="topbar"><div className="topbar-inner">
      <button className="wordmark" aria-label="LexiBox home" onClick={() => navigate('today')}><span><Layers3 size={22} strokeWidth={2.25} /></span> LexiBox</button>
      <label className="language-control">
        <span className="language-code">{language?.code.slice(0, 2).toUpperCase()}</span>
        <select aria-label="Current study language" value={data.settings.language} onChange={(event) => changeLanguage(event.target.value)} disabled={navHidden}>
          {data.settings.languages.map((item) => <option value={item.code} key={item.code}>{item.name}</option>)}
        </select><ChevronDown size={15} />
      </label>
    </div></header>
    <main className="main-content" id="main">
      {notice && <div className="inline-notice sticky-notice" role="alert">{notice}<button className="text-button" onClick={() => setNotice('')}>Dismiss</button></div>}
      {page === 'today' && <Today {...{ data, day, mode }} onMode={setMode} begin={() => void begin()} resume={() => void resume()}
        openPractice={() => navigate('practice')} openVocabulary={() => { setTransfer(null); setEditId('new'); navigate('vocabulary'); }} openTransfer={openTransfer} openProgress={() => navigate('progress')} />}
      {page === 'practice' && <Practice {...{ data, day, mode, setMode, commit, speak, sessionVisible, setSessionVisible }} busy={writes > 0} />}
      {page === 'vocabulary' && <Vocabulary {...{ data, commit, speak, editId, setEditId, transfer, setTransfer }} busy={writes > 0} />}
      {page === 'progress' && <Progress {...{ data, day, mode }} onMode={setMode} />}
      {page === 'settings' && <Settings data={data} commit={commit} speak={speak} openTransfer={openTransfer} />}
    </main>
    {!navHidden && <nav className="bottom-nav" aria-label="Main navigation"><div className="nav-inner">
      {pages.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => { if (id === 'vocabulary') { setEditId(null); setTransfer(null); } navigate(id); }}
        aria-current={page === id ? 'page' : undefined}><span><Icon size={21} /></span>{label}</button>)}
    </div></nav>}
  </div>;
}

paintTheme(window.matchMedia('(prefers-color-scheme: dark)').matches);
const root = createRoot(document.getElementById('root')!);
root.render(<div className="boot"><span className="brand-icon"><Layers3 /></span><p role="status">Opening LexiBox…</p></div>);
void openRepository().then((repository) => root.render(<ConfirmProvider><App repository={repository} /></ConfirmProvider>), (error: unknown) => root.render(
  <div className="boot"><span className="brand-icon"><Layers3 /></span><h1>LexiBox couldn’t open</h1>
    <p role="alert">{message(error)}</p><button className="button primary" onClick={() => location.reload()}><RotateCcw size={17} /> Try again</button></div>,
));
