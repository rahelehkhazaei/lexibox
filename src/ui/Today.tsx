import { ArrowRight, BookOpenText, CalendarDays, Clock3, Layers3, Play, Plus, Sparkles } from 'lucide-react';
import { candidates, compatible } from '../domain/session';
import { allowance } from '../domain/study';
import type { Data, Mode } from '../domain/model';
import type { TransferView } from './BulkTransfer';
import { LibraryEmptyActions } from './Vocabulary';
import { BoxStrip, Empty, ModeSelect, SectionHeader, elapsed, modeName } from './shared';

export function Today({ data, day, mode, onMode, begin, resume, openPractice, openVocabulary, openProgress, openTransfer }: {
  data: Data; day: string; mode: Mode; onMode: (mode: Mode) => void;
  begin: () => void; resume: () => void; openPractice: () => void; openVocabulary: () => void; openProgress: () => void; openTransfer: (view: TransferView) => void;
}) {
  const language = data.settings.language;
  const name = data.settings.languages.find((item) => item.code === language)?.name ?? language;
  const entries = data.entries.filter((item) => item.language === language);
  const due = candidates(data, { mode, language, scope: 'due', collectionId: '', shuffle: false }, day).length;
  const entryIds = new Set(entries.map((item) => item.id));
  const reviews = data.reviews.filter((item) => item.mode === mode && entryIds.has(item.entryId));
  const boxes = Array.from({ length: 5 }, (_, i) => reviews.filter((item) => item.box === i + 1).length);
  const unassessed = entries.filter((entry) => compatible(entry, mode)).length - reviews.length;
  const study = allowance(data, day, language);
  const progress = Math.min(1, study.used / study.target);
  const session = data.session?.status !== 'complete' ? data.session : null;
  const date = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
  if (!entries.length && !session) return <>
    <SectionHeader title="Today" />
    <Empty title="Build your vocabulary">
      <p>Add your first word or import a list to start practising.</p>
      <LibraryEmptyActions add={openVocabulary} open={openTransfer} />
    </Empty>
  </>;
  return <>
    <SectionHeader title="Today">
      <span className="date-pill"><CalendarDays size={16} />{date}</span>
    </SectionHeader>
    <section className="hero" aria-labelledby="review-title">
      <div className="hero-art" aria-hidden="true"><div /><div /><div><Layers3 /></div><Sparkles /></div>
      <div className="hero-copy">
        <span className="hero-label"><Layers3 size={15} /> Daily review</span>
        <h2 id="review-title">{due ? `${due} ready to review` : 'You’re all caught up'}</h2>
        <p>{modeName(mode, name)}</p>
        <button className="button hero-button" onClick={session ? resume : due ? begin : openPractice}
          disabled={!session && due > 0 && !study.remaining}>
          {session ? 'Resume session' : due ? 'Start review' : 'Explore practice'} <ArrowRight size={18} />
        </button>
        {!study.remaining && <p className="hero-limit">Daily study allowance reached.</p>}
      </div>
    </section>
    <section className="stat-grid" aria-label="Today’s activity">
      <div className="panel stat"><span className="tile-icon"><Clock3 size={21} /></span><div>
        <span className="muted small">Study today</span>
        <div><strong>{elapsed(study.used)}</strong><span className="muted small"> / {study.target / 60}m goal</span></div>
        <progress value={progress} max={1} aria-label="Daily study goal" />
      </div></div>
      <button className="panel stat stat-button" onClick={openVocabulary}><span className="tile-icon mint"><BookOpenText size={21} /></span>
        <div><span className="muted small">Vocabulary</span><strong>{entries.length}</strong><span className="muted small"> words and phrases</span></div>
        <ArrowRight size={18} className="stat-arrow" />
      </button>
    </section>
    <section className="panel panel-pad">
      <div className="section-line"><div><h2>Leitner boxes</h2><p>{unassessed} unassessed in this mode</p></div><ModeSelect value={mode} onChange={onMode} language={name} /></div>
      <BoxStrip boxes={boxes} />
      <button className="text-button" onClick={openProgress}>View progress <ArrowRight size={16} /></button>
    </section>
    <div className="today-actions">
      <button className="button secondary" onClick={openPractice}><Play size={16} /> All practice options</button>
      <button className="button secondary" onClick={openVocabulary}><Plus size={17} /> Add vocabulary</button>
    </div>
  </>;
}
