import { useState } from 'react';
import { addDays } from '../domain/dates';
import { isDue } from '../domain/leitner';
import type { Data, Mode } from '../domain/model';
import { compatible } from '../domain/session';
import { activityStats, dateWindow } from '../domain/study';
import { BoxStrip, ModeSelect, SectionHeader } from './shared';

function duration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

export function Progress({ data, day, mode, onMode }: { data: Data; day: string; mode: Mode; onMode: (mode: Mode) => void }) {
  const [range, setRange] = useState('today');
  const [from, setFrom] = useState(day);
  const [until, setUntil] = useState(day);
  const [chart, setChart] = useState(7);
  const [start, end] = range === 'custom' ? [from, until] : dateWindow(range, day);
  const stats = activityStats(data, start, end);
  const lifetime = activityStats(data);
  const language = data.settings.language;
  const name = data.settings.languages.find((item) => item.code === language)?.name ?? language;
  const entries = data.entries.filter((item) => item.language === language && !item.archived);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const reviews = data.reviews.filter((item) => item.mode === mode && byId.has(item.entryId));
  const assessed = new Set(reviews.map((item) => item.entryId));
  const due = reviews.filter((row) => isDue(row, day)).length + entries.filter((entry) => compatible(entry, mode) && !assessed.has(entry.id)).length;
  const boxes = Array.from({ length: 5 }, (_, i) => reviews.filter((row) => row.box === i + 1).length);
  const history = data.history.slice(-25).reverse();
  const byDay = new Map<string, number>();
  for (const { day: date, seconds } of [...data.study, ...data.activity ?? []]) byDay.set(date, (byDay.get(date) ?? 0) + seconds);
  const values = Array.from({ length: chart }, (_, i) => addDays(day, i - chart + 1))
    .map((date) => ({ date, seconds: byDay.get(date) ?? 0 }));
  const max = Math.max(1, ...values.map(({ seconds }) => seconds));
  const metrics = [
    ['Active time', duration(stats.total)], ['Dictionary', duration(stats.dictionary)], ['Practice', duration(stats.practice)],
    ['Sessions', stats.sessions], ['Words saved', stats.saved], ['Words reviewed', stats.reviewed],
    ['Mastered in a mode', stats.mastered], ['First-attempt accuracy', stats.accuracy === null ? '—' : `${Math.round(stats.accuracy * 100)}%`],
    ['Correct answers', stats.correct], ['Incorrect answers', stats.incorrect],
  ];
  return <>
    <SectionHeader title="Activity" />
    <section className="activity-section">
      <div className="section-line"><h2>Study time</h2>
        <select aria-label="Activity period" value={range} onChange={(event) => setRange(event.target.value)}>
          <option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">This week</option>
          <option value="month">This month</option><option value="all">All time</option><option value="custom">Custom dates</option>
        </select>
      </div>
      {range === 'custom' && <div className="fields-grid">
        <label className="field">From<input type="date" value={from} max={until} onChange={(event) => event.target.value && setFrom(event.target.value)} /></label>
        <label className="field">Through<input type="date" value={until} min={from} max={day} onChange={(event) => event.target.value && setUntil(event.target.value)} /></label>
      </div>}
      <dl className="activity-metrics">{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <p className="muted small">Lifetime recorded time · {duration(lifetime.total)}</p>
    </section>
    <section className="activity-section">
      <div className="section-line"><h2>Time by day</h2>
        <select aria-label="Chart range" value={chart} onChange={(event) => setChart(Number(event.target.value))}>
          <option value={7}>7 days</option><option value={30}>30 days</option>
        </select>
      </div>
      <div className="activity-chart" style={{ '--columns': chart } as React.CSSProperties}>{values.map(({ date, seconds }, i) =>
        <div key={date} title={`${date} · ${duration(seconds)}`} aria-label={`${date} · ${duration(seconds)}`}>
          <i style={{ height: `${seconds / max * 100}%` }} />
          {chart === 7 || i % 5 === 0 ? <small>{date.slice(8)}</small> : null}
        </div>)}</div>
    </section>
    <section className="activity-section">
      <div className="section-line"><div><h2>Leitner boxes</h2><p className="muted small">{due} due in this mode</p></div><ModeSelect value={mode} onChange={onMode} language={name} /></div>
      <BoxStrip boxes={boxes} />
      {reviews.length > 0 && <details><summary>Review dates</summary><ul className="record-list">
        {[...reviews].sort((a, b) => a.dueDay.localeCompare(b.dueDay)).slice(0, 100).map((review) => <li key={review.entryId}>
          <div><strong lang={language}>{byId.get(review.entryId)?.spelling}</strong><p>Box {review.box}</p></div>
          <time dateTime={review.dueDay}>{review.dueDay}</time></li>)}
      </ul></details>}
    </section>
    <details className="activity-section"><summary>Recent review history</summary>
      {!history.length ? <p className="muted small">Review a word to start recording your history.</p> : <ul className="record-list">
        {history.map((event) => <li key={event.id}><div>
          <strong>{data.entries.find((entry) => entry.id === event.entryId)?.spelling ?? 'Deleted entry'}</strong>
          <p>{event.mode} · {event.kind === 'attempt' ? event.evaluation.verdict : event.kind === 'review' ? `${event.grade} → Box ${event.after}` : 'manual correction'}</p>
          </div><time dateTime={event.stamp.day}>{event.stamp.day}</time></li>)}</ul>}
    </details>
  </>;
}
