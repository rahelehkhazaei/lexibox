import { ArrowRight, Clock3 } from 'lucide-react';
import { candidates } from '../domain/session';
import { allowance } from '../domain/study';
import type { Data, Mode } from '../domain/model';
import type { TransferView } from './BulkTransfer';
import { LibraryEmptyActions } from './Vocabulary';
import { Empty, SectionHeader, elapsed, modeName } from './shared';

export function Today({ data, day, mode, begin, resume, openPractice, openVocabulary, openTransfer }: {
  data: Data; day: string; mode: Mode;
  begin: () => void; resume: () => void; openPractice: () => void; openVocabulary: () => void; openTransfer: (view: TransferView) => void;
}) {
  const language = data.settings.language;
  const name = data.settings.languages.find((item) => item.code === language)?.name ?? language;
  const hasVocabulary = data.entries.some((item) => item.language === language);
  const due = candidates(data, { mode, language, scope: 'due', collectionId: '', shuffle: false }, day).length;
  const study = allowance(data, day, language);
  const session = data.session?.status !== 'complete' ? data.session : null;
  if (!hasVocabulary && !session) return <>
    <SectionHeader title="Today" />
    <Empty title="Build your vocabulary">
      <p>Add your first word or import a list to start practising.</p>
      <LibraryEmptyActions add={openVocabulary} open={openTransfer} />
    </Empty>
  </>;
  return <>
    <SectionHeader title="Today" />
    <section className="panel panel-pad daily-focus" aria-labelledby="review-title">
      <h2 id="review-title">{session ? 'Continue your session' : due ? `${due} ${due === 1 ? 'word' : 'words'} ready to review` : 'You’re all caught up'}</h2>
      <p className="muted">{session ? `Question ${session.cursor + 1} of ${session.queue.length}` : due ? modeName(mode, name) : 'You can practise any word from your library.'}</p>
      <button className="button primary" onClick={session ? resume : due ? begin : openPractice}
        disabled={!session && due > 0 && !study.remaining}>
        {session ? 'Resume session' : due ? 'Start review' : 'Choose practice'} <ArrowRight size={18} />
      </button>
      {!study.remaining && <p className="muted small">Daily study allowance reached.</p>}
    </section>
    <section className="panel panel-pad daily-time" aria-label="Daily study time">
      <div className="section-line">
        <h2><Clock3 size={17} /> Study today</h2>
        <span className="muted small">{elapsed(study.used)} of {study.target / 60}m</span>
      </div>
      <progress value={Math.min(1, study.used / study.target)} max={1} aria-label="Daily study goal" />
    </section>
  </>;
}
