import { ArrowRight, Check, CircleHelp, Pause, Play, RotateCcw, Shuffle, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { studyStamp } from '../domain/dates';
import type { Data, Grade, Mode, Scope, SessionConfig } from '../domain/model';
import { candidates, closeSession, contextPosition, correctRejection, currentEntry, expected, next, promptFor, startSession, submit } from '../domain/session';
import { allowance } from '../domain/study';
import { phoneticsFor } from '../domain/phonetics';
import { isAndroid } from '../native';
import { useConfirmation } from './Confirmation';
import { EntryExamples } from './EntryExamples';
import { AudioButton, BoxStrip, Empty, ModeSelect, SectionHeader, modeDescriptions, modeName } from './shared';
import type { Commit, Speak } from './shared';

const scopes: { value: Scope; label: string }[] = [
  { value: 'due', label: 'Due for review' }, { value: 'difficult', label: 'Difficult words' },
  { value: 'all', label: 'All vocabulary' }, { value: 'collection', label: 'By collection' },
];
const grades: Grade[] = ['again', 'hard', 'good', 'easy'];

export function Practice({ data, day, mode, setMode, commit, speak, sessionVisible, setSessionVisible, busy, addWord }: {
  data: Data; day: string; mode: Mode; setMode: (mode: Mode) => void; commit: Commit; speak: Speak;
  sessionVisible: boolean; setSessionVisible: (value: boolean) => void; busy: boolean; addWord?: () => void;
}) {
  const confirm = useConfirmation();
  const [scope, setScope] = useState<Scope>('due');
  const [collectionId, setCollection] = useState('');
  const [shuffle, setShuffle] = useState(false);
  const session = data.session;
  const language = data.settings.language;
  const name = data.settings.languages.find((item) => item.code === language)?.name ?? language;
  const config: SessionConfig = { mode, scope, language, collectionId, shuffle };
  const collections = data.collections.filter((item) => item.language === language);
  const available = candidates(data, config, day).length;
  const limit = !allowance(data, day, language).remaining;
  const sessionLimit = session ? !allowance(data, day, session.config.language).remaining : false;
  const resume = async () => {
    if (session?.status === 'paused') await commit((current) => current.session ? { ...current, session: { ...current.session, status: 'active' } } : current);
    setSessionVisible(true);
  };
  if (session && sessionVisible) return <PracticeSession key={session.id} {...{ data, commit, speak, day, busy }}
    limit={sessionLimit} goBack={() => setSessionVisible(false)} />;
  if ((!session || session.status === 'complete') && !data.entries.some((entry) => entry.language === language)) return <>
    <SectionHeader title="Practice" />
    <Empty title="Practice starts with a word">
      <p>Add a word to your vocabulary to start a session.</p>
      {addWord && <button className="button primary" onClick={addWord}>Add Word</button>}
    </Empty>
  </>;
  return <>
    <SectionHeader title="Practice" />
    {session && session.status !== 'complete' && <div className="panel resume-panel">
      <div><h2>Session in progress</h2><p>{session.cursor} of {session.queue.length} questions completed</p></div>
      <button className="button secondary" onClick={() => void resume()} disabled={busy || (sessionLimit && !session.attempt)}><Play size={16} /> Resume</button>
      <button className="button text-button" onClick={() => void commit((current) => closeSession(current, studyStamp()))} disabled={busy}>End</button>
    </div>}
    <section className="panel panel-pad practice-setup">
      <label className="field">Training mode<ModeSelect value={mode} onChange={setMode} language={name} /></label>
      <p className="muted small">{modeDescriptions[mode]}</p>
      <details className="word-extra">
        <summary>Session options · {scopes.find((item) => item.value === scope)?.label}</summary>
        <label className="field">What to practise<select value={scope} onChange={(event) => setScope(event.target.value as Scope)}>
          {scopes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select></label>
        {scope === 'collection' && <label className="field">Collection<select value={collectionId} onChange={(event) => setCollection(event.target.value)}>
          <option value="">Select a collection</option>{collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        <label className="checkbox"><input type="checkbox" checked={shuffle} onChange={(event) => setShuffle(event.target.checked)} /><Shuffle size={15} /> Shuffle</label>
      </details>
      <div className="section-line start-line">
        <p role="status">{limit ? 'Daily study allowance reached.' : `${available} eligible ${available === 1 ? 'entry' : 'entries'}`}</p>
        <button className="button primary" disabled={!available || limit || busy} onClick={async () => {
          if (session && session.status !== 'complete' && !await confirm({ title: 'Start a new session?', message: 'Your saved session will end. Its submitted reviews stay in your history.', action: 'Start practice' })) return;
          const saved = await commit((current) => {
            const stamp = studyStamp();
            if (!allowance(current, stamp.day, config.language).remaining || !candidates(current, config, stamp.day).length) return current;
            return startSession(closeSession(current, stamp), config, stamp);
          });
          if (saved?.session) setSessionVisible(true);
        }}><Play size={17} /> Start practice</button>
      </div>
    </section>
  </>;
}

function PracticeSession({ data, commit, speak, day, busy, limit, goBack }: {
  data: Data; commit: Commit; speak: Speak; day: string; busy: boolean; limit: boolean; goBack: () => void;
}) {
  const confirm = useConfirmation();
  const session = data.session!;
  const question = currentEntry(data);
  const attempt = session.attempt;
  const [typed, setTyped] = useState(session.input);
  const [correcting, setCorrecting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const draft = useRef(session.input);
  const { config } = session;
  const name = data.settings.languages.find((language) => language.code === config.language)?.name ?? config.language;
  const first = Object.values(session.first);
  const accuracy = first.length ? `${Math.round(first.filter(Boolean).length * 100 / first.length)}%` : '—';

  const advance = async () => {
    if (await commit((current) => next(current, studyStamp()))) {
      draft.current = '';
      setTyped('');
      setCorrecting(false);
      requestAnimationFrame(() => questionRef.current?.focus());
    }
  };
  useEffect(() => {
    if (typed === session.input || attempt || session.status !== 'active') return;
    const timeout = window.setTimeout(() => {
      void commit((current) => current.session?.id === session.id && current.session.cursor === session.cursor && !current.session.attempt
        ? { ...current, session: { ...current.session, input: draft.current } } : current);
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [attempt, commit, session.cursor, session.id, session.input, session.status, typed]);
  useEffect(() => {
    if (attempt) resultRef.current?.focus();
  }, [attempt]);

  const pause = async () => {
    const saved = await commit((current) => current.session ? {
      ...current, session: { ...current.session, input: draft.current, status: 'paused' },
    } : current);
    if (saved) goBack();
  };
  const end = async () => {
    if (await commit((current) => closeSession(current, studyStamp()))) goBack();
  };
  const restart = async () => {
    if (limit || !await confirm({ title: 'Restart practice?', message: 'Start again with your current vocabulary and review schedule.', action: 'Restart' })) return;
    await commit((current) => {
      const stamp = studyStamp();
      if (!allowance(current, stamp.day, config.language).remaining) return current;
      const settled = closeSession(current, stamp);
      if (!candidates(settled, config, stamp.day).length) return { ...settled, session: { ...session, status: 'complete', cursor: session.queue.length, attempt: null } };
      return startSession(settled, config, stamp);
    });
  };
  if (session.status === 'complete' || !question) return <>
    <SectionHeader title="Practice complete" />
    <Empty title={accuracy === '—' ? 'Session finished' : `${accuracy} first-attempt accuracy`}>
      <p>{first.length} words and phrases assessed. Review results have been saved.</p>
      <div className="action-row"><button className="button primary" onClick={goBack}>Back to practice</button>
        <button className="button secondary" onClick={() => void restart()} disabled={busy || limit}><RotateCcw size={16} /> Restart</button></div>
    </Empty>
  </>;

  const phonetics = attempt ? phoneticsFor(question) : undefined;
  const contextIndex = contextPosition(data, question);
  const prompt = promptFor(question, config.mode, name, contextIndex);
  const due = candidates(data, { ...config, scope: 'due' }, day).length;
  const languageEntries = new Set(data.entries.filter((entry) => entry.language === config.language).map((entry) => entry.id));
  const boxes = Array.from({ length: 5 }, (_, i) => data.reviews.filter((review) => review.mode === config.mode && review.box === i + 1 && languageEntries.has(review.entryId)).length);
  const corrected = attempt && data.history.some((event) => event.kind === 'correction' && event.attemptId === attempt.id);
  const answer = async (forgotten: boolean) => {
    inputRef.current?.blur();
    const saved = await commit((current) => submit(current, draft.current, studyStamp(), forgotten));
    if (saved?.session?.attempt && saved.settings.autoplay && isAndroid) speak(question.language, question.spelling);
  };

  return <>
    <div className="session-top">
      <div><strong>{modeName(config.mode, name)}</strong><span>Question {session.cursor + 1} of {session.queue.length}</span></div>
      <button className="icon-button" title="Pause session" aria-label="Pause session" onClick={() => void pause()} disabled={busy}><Pause size={19} /></button>
    </div>
    <progress className="session-progress" max={session.queue.length} value={session.cursor} aria-label="Session progress" />
    {limit && <p className="inline-notice" role="status">Daily study allowance reached. You can finish reviewing any answer you’ve already submitted.</p>}
    {!attempt && <section className="panel question-card">
      <p className="question-instruction">{prompt.instruction}</p>
      <h1 tabIndex={-1} ref={questionRef} lang={prompt.audio || config.mode === 'production' || config.mode === 'context' ? 'en' : question.language}>{prompt.prompt}</h1>
      {prompt.audio && <div className="action-row">
        <AudioButton onClick={() => speak(question.language, question.spelling)}>Play audio</AudioButton>
        <AudioButton disabled={!isAndroid || busy} onClick={async () => {
          const saved = await commit((current) => current.session ? { ...current, session: { ...current.session, hintUsed: true } } : current);
          if (saved) speak(question.language, question.spelling, true);
        }}>Play slowly</AudioButton>
      </div>}
      {prompt.audio && !isAndroid && <p className="muted small">Listening prompts use Android’s text-to-speech engine.</p>}
      <form onSubmit={(event) => { event.preventDefault(); if (!busy && !limit && typed.trim()) void answer(false); }}>
        <label className="field">Your answer<input ref={inputRef} value={typed} onChange={(event) => { draft.current = event.target.value; setTyped(draft.current); }}
          placeholder="Type your answer" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" maxLength={1000} disabled={limit} /></label>
        <div className="action-row">
          <button className="button primary" disabled={!typed.trim() || busy || limit || (prompt.audio && !isAndroid)}><Check size={18} /> Check answer</button>
          <button type="button" className="button secondary" disabled={busy || limit} onClick={() => void answer(true)}><CircleHelp size={17} />{config.mode === 'flashcard' ? 'Reveal answer' : 'I don’t know'}</button>
        </div>
      </form>
    </section>}
    {attempt && <section className="panel panel-pad feedback" aria-label="Answer feedback">
      <div className={attempt.evaluation.correct ? 'result correct' : 'result missed'}><span>{attempt.evaluation.correct ? <Check size={17} /> : <CircleHelp size={17} />}</span>
        <div><strong>{corrected ? 'Correction recorded' : attempt.evaluation.correct ? 'Correct recall' : 'Review this answer'}</strong>
          {attempt.evaluation.verdict !== 'exact' && <p>{attempt.evaluation.explanation}
            {attempt.answer && !attempt.evaluation.correct ? ` You entered “${attempt.answer}”.` : ''}</p>}</div></div>
      <h2 className="feedback-answer" tabIndex={-1} ref={resultRef} lang={question.language}>{question.stressed || question.spelling}</h2>
      {question.stressed && question.stressed !== question.spelling && <p className="muted" lang={question.language}>{question.spelling}</p>}
      {config.mode === 'context' && <p><strong>Expected here</strong> <span lang={question.language}>{expected(question, config.mode, contextIndex).join(' · ')}</span></p>}
      {question.meanings.length > 0 && <p className="meaning">{question.meanings.join(' · ')}</p>}
      {phonetics && <p className="muted"><strong>{phonetics.approximate ? 'Approximate phonetics' : 'Phonetics'}</strong> {phonetics.text}</p>}
      <div className="action-row"><AudioButton onClick={() => speak(question.language, question.spelling)}>Pronounce</AudioButton>
        <AudioButton onClick={() => speak(question.language, question.spelling, true)}>Slow</AudioButton></div>
      <EntryExamples language={question.language} spelling={question.spelling} examples={question.examples} speak={speak} />
      {attempt.evaluation.correct && <div className="rating"><h3>How well did you recall it?</h3>
        <div className="chips">{grades.map((grade) => <button key={grade} className="chip" aria-pressed={session.grade === grade}
          disabled={busy || (!attempt.evaluation.correct && grade !== 'again')} onClick={() => void commit((current) =>
            current.session ? { ...current, session: { ...current.session, grade } } : current)}>{grade[0].toUpperCase() + grade.slice(1)}</button>)}</div>
      </div>}
      <button className="button primary next-button" disabled={busy} onClick={() => void advance()}>Next <ArrowRight size={17} /></button>
      {[question.ipa, question.partOfSpeech, question.gender, question.grammar, question.aspect, question.partner, question.inflections].some(Boolean) &&
        <details className="word-extra">
          <summary>Word details</summary>
          {question.ipa && <p>IPA · {question.ipa}</p>}
          <p>{[question.partOfSpeech, question.gender, question.grammar, question.aspect, question.partner && `Aspectual partner: ${question.partner}`].filter(Boolean).join(' · ')}</p>
          {question.inflections && <p className="preline">{question.inflections}</p>}
        </details>}
      {!attempt.evaluation.correct && attempt.answer && !corrected && <div className="correction">
        <button className="text-button" onClick={() => setCorrecting(!correcting)}>My answer should be accepted</button>
        {correcting && <div className="action-row">
          <button className="button secondary" disabled={busy} onClick={() => void commit((current) => correctRejection(current, studyStamp(), false))}>Record correction</button>
          <button className="button secondary" disabled={busy} onClick={() => void commit((current) => correctRejection(current, studyStamp(), true))}>Also accept this wording</button>
        </div>}
      </div>}
    </section>}
    <details className="panel panel-pad session-boxes">
      <summary>Session details</summary>
      <div className="session-stats" aria-label="Session statistics">
        <span><strong>{accuracy}</strong> first-attempt accuracy</span><span><strong>{session.queue.length - session.cursor}</strong> remaining</span><span><strong>{due}</strong> due</span>
      </div>
      <BoxStrip boxes={boxes} />
      <div className="action-row session-bottom">
        <button className="button secondary" disabled={busy || limit} onClick={() => void restart()}><RotateCcw size={16} /> Restart</button>
        <button className="button secondary" disabled={busy} onClick={() => void end()}><X size={16} /> End session</button>
      </div>
    </details>
  </>;
}
