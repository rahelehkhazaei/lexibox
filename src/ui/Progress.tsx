import { Activity, CalendarDays, Clock3, Hash, Target, TrendingUp } from 'lucide-react';
import { localDay, addDays, daysBetween } from '../domain/dates';
import { intervals, isDue } from '../domain/leitner';
import type { Data, Mode } from '../domain/model';
import { compatible } from '../domain/session';
import { BoxStrip, ModeSelect, SectionHeader, elapsed } from './shared';

export function Progress({ data, day, mode, onMode }: { data: Data; day: string; mode: Mode; onMode: (mode: Mode) => void }) {
  const language = data.settings.language;
  const name = data.settings.languages.find((item) => item.code === language)?.name ?? language;
  const entries = data.entries.filter((item) => item.language === language);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const attempts = data.history.filter((event) => event.kind === 'attempt').filter((event) => byId.has(event.entryId));
  const first = attempts.filter((item) => item.first);
  const corrections = new Set(data.history.filter((event) => event.kind === 'correction').map((event) => event.attemptId));
  const hit = first.filter((item) => item.evaluation.correct || corrections.has(item.id)).length;
  const problems = new Map<string, number>();
  for (const attempt of attempts) {
    if (!attempt.evaluation.correct && !corrections.has(attempt.id)) problems.set(attempt.entryId, (problems.get(attempt.entryId) ?? 0) + 1);
  }
  const recurring = [...problems].filter(([, count]) => count > 1).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const totalTime = data.study.filter((item) => item.language === language).reduce((sum, item) => sum + item.seconds, 0);
  const reviews = data.reviews.filter((item) => item.mode === mode && byId.has(item.entryId));
  const reviewed = new Set(reviews.map((item) => item.entryId));
  const unassessed = entries.filter((entry) => compatible(entry, mode) && !reviewed.has(entry.id)).length;
  const boxes = Array.from({ length: 5 }, (_, i) => reviews.filter((review) => review.box === i + 1).length);
  const due = reviews.filter((review) => isDue(review, day)).length + unassessed;
  const growth = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((date) => ({
    date, count: entries.filter((item) => localDay(new Date(item.createdAt)) === date).length,
  }));
  const max = Math.max(1, ...growth.map((item) => item.count));
  const weekday = (date: string) => new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  return <>
    <SectionHeader title="Progress" description={`${name} study activity`} />
    <div className="stat-grid progress-stats">
      <div className="panel stat"><span className="tile-icon"><Target size={20} /></span><div><span className="muted small">First-attempt accuracy</span><strong>{first.length ? `${Math.round(hit * 100 / first.length)}%` : '—'}</strong></div></div>
      <div className="panel stat"><span className="tile-icon mint"><Clock3 size={20} /></span><div><span className="muted small">Time studied</span><strong>{elapsed(totalTime)}</strong></div></div>
      <div className="panel stat"><span className="tile-icon"><Hash size={20} /></span><div><span className="muted small">Total attempts</span><strong>{attempts.length}</strong></div></div>
      <div className="panel stat"><span className="tile-icon mint"><CalendarDays size={20} /></span><div><span className="muted small">Due in this mode</span><strong>{due}</strong></div></div>
    </div>
    <section className="panel panel-pad">
      <div className="section-line"><div><h2>Review schedule</h2><p>{unassessed} unassessed · planned intervals of {intervals.join(', ')} days</p></div><ModeSelect value={mode} onChange={onMode} language={name} /></div>
      <BoxStrip boxes={boxes} />
      {reviews.length ? <details><summary>Review dates</summary><ul className="record-list">
        {[...reviews].sort((a, b) => a.dueDay.localeCompare(b.dueDay)).map((review) => <li key={review.entryId}>
          <div><strong lang={language}>{byId.get(review.entryId)?.spelling}</strong><p>Box {review.box} · {Math.max(0, daysBetween(review.lastReviewed.day, review.dueDay))} days scheduled</p></div>
          <time dateTime={review.dueDay}>{review.dueDay}</time>
        </li>)}
      </ul></details> : <p className="muted small">Review a word in this mode to see its schedule.</p>}
    </section>
    <section className="panel panel-pad">
      <div className="section-line"><div><h2>Vocabulary growth</h2><p>Entries added over the last seven days</p></div><span className="tile-icon"><TrendingUp size={21} /></span></div>
      <div className="growth-chart">{growth.map(({ date, count }) => <div key={date} className="growth-column" aria-label={`${date}: ${count} entries added`}>
        <strong>{count}</strong><div><i style={{ height: `${count / max * 100}%` }} /></div><small>{weekday(date)}</small>
      </div>)}</div>
    </section>
    <section className="panel panel-pad">
      <div className="section-line"><div><h2>Recurring mistakes</h2><p>Entries missed more than once</p></div><span className="tile-icon mint"><Activity size={21} /></span></div>
      {recurring.length ? <ul className="record-list">{recurring.map(([id, count]) => <li key={id}><strong lang={language}>{byId.get(id)?.spelling}</strong><span>{count} misses</span></li>)}</ul>
        : <p className="muted small">Repeated misses appear here after practice.</p>}
    </section>
    <section className="panel panel-pad">
      <h2>Review history</h2>
      {!data.history.length ? <p className="muted small">Your attempts, ratings and corrections will appear here.</p>
        : <ul className="record-list">{data.history.filter((event) => byId.has(event.entryId) || !data.entries.some((entry) => entry.id === event.entryId)).slice(-30).reverse().map((event) =>
          <li key={event.id}><div><strong lang={byId.has(event.entryId) ? language : 'en'}>{byId.get(event.entryId)?.spelling ?? 'Deleted entry'}</strong>
            <p>{event.mode} · {event.kind === 'attempt' ? event.evaluation.verdict : event.kind === 'review' ? `${event.grade} → Box ${event.after}` : 'manual correction'}</p></div>
            <time dateTime={event.stamp.day}>{event.stamp.day}</time></li>)}</ul>}
      <p className="muted small">Full history is included in backups.</p>
    </section>
  </>;
}
