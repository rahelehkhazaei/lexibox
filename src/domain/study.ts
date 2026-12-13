import { addDays, localDay } from './dates';
import type { ActivitySection, Data } from './model';

export function addActivity(data: Data, day: string, section: ActivitySection, seconds: number, sessions = 0): Data {
  if (seconds <= 0 && sessions <= 0) return data;
  const id = JSON.stringify([day, section]);
  const activity = data.activity ?? [];
  const previous = activity.find((item) => item.id === id);
  const updated = { id, day, section, seconds: (previous?.seconds ?? 0) + seconds, sessions: (previous?.sessions ?? 0) + sessions };
  return { ...data, activity: previous ? activity.map((item) => item === previous ? updated : item) : [...activity, updated] };
}

interface Moment { mono: number; wall: number; zone: string }
export interface ActivitySlice { day: string; section: ActivitySection; seconds: number }

export class ActivityClock {
  private cursor: Moment | null = null;
  private lastInteraction = 0;
  private section: ActivitySection = 'other';

  start(section: ActivitySection, at: Moment) {
    this.cursor = at;
    this.section = section;
    this.lastInteraction = at.mono;
  }

  interact(at: Moment) {
    const slices = this.flush(at);
    this.lastInteraction = at.mono;
    return slices;
  }

  stop(at: Moment) {
    const slices = this.flush(at);
    this.cursor = null;
    return slices;
  }

  flush(at: Moment): ActivitySlice[] {
    if (!this.cursor) return [];
    const idle = this.section === 'dictionary' ? 300_000 : 120_000;
    const start = this.cursor;
    const activeUntil = Math.min(at.mono, this.lastInteraction + idle);
    const seconds = Math.max(0, Math.floor((activeUntil - start.mono) / 1000));
    const duration = seconds * 1000;
    this.cursor = at.mono >= this.lastInteraction + idle || at.zone !== start.zone || Math.abs((at.wall - start.wall) - (at.mono - start.mono)) > 1500
      ? at : { ...start, mono: start.mono + duration, wall: start.wall + duration };
    if (!seconds) return [];
    const day = localDay(new Date(start.wall), start.zone);
    const last = localDay(new Date(start.wall + duration - 1), start.zone);
    if (last === day) return [{ day, section: this.section, seconds }];
    let left = 0;
    let right = seconds;
    while (right - left > 1) {
      const mid = Math.floor((left + right) / 2);
      if (localDay(new Date(start.wall + mid * 1000), start.zone) === day) left = mid;
      else right = mid;
    }
    return [{ day, section: this.section, seconds: right }, { day: last, section: this.section, seconds: seconds - right }].filter((slice) => slice.seconds > 0);
  }
}

export function activityStats(data: Data, from = '', through = '9999-12-31') {
  const within = (day: string) => day >= from && day <= through;
  const records = (data.activity ?? []).filter(({ day }) => within(day));
  const attempts = data.history.filter((event) => event.kind === 'attempt').filter((event) => within(event.stamp.day));
  const legacy = data.study.filter(({ day }) => within(day)).reduce((sum, item) => sum + item.seconds, 0);
  const seconds = (section: ActivitySection) => records.filter((row) => row.section === section).reduce((sum, item) => sum + item.seconds, 0);
  const first = attempts.filter((event) => event.first);
  const corrected = new Set(data.history.filter((event) => event.kind === 'correction').map((event) => event.attemptId));
  const proposed = records.reduce((sum, item) => sum + item.sessions, 0);
  return {
    total: records.reduce((sum, row) => sum + row.seconds, 0) + legacy,
    dictionary: seconds('dictionary'),
    practice: seconds('practice') + legacy,
    saved: data.entries.filter((entry) => within(localDay(new Date(entry.createdAt)))).length,
    reviewed: new Set(attempts.map((event) => event.entryId)).size,
    sessions: Math.max(proposed, new Set(attempts.map((event) => event.sessionId)).size),
    correct: attempts.filter((event) => event.evaluation.correct || corrected.has(event.id)).length,
    incorrect: attempts.filter((event) => !event.evaluation.correct && !corrected.has(event.id)).length,
    accuracy: first.length ? first.filter((event) => event.evaluation.correct || corrected.has(event.id)).length / first.length : null,
    mastered: new Set(data.reviews.filter((review) => review.box === 5 && within(review.lastReviewed.day)).map((item) => item.entryId)).size,
  };
}

export function dateWindow(range: string, today: string): [string, string] {
  if (range === 'today') return [today, today];
  if (range === 'yesterday') { const yesterday = addDays(today, -1); return [yesterday, yesterday]; }
  if (range === 'week') {
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    return [addDays(today, -((weekday + 6) % 7)), today];
  }
  if (range === 'month') return [today.slice(0, 8) + '01', today];
  return ['', today];
}
