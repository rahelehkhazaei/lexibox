import type { Stamp } from './model';

export function localDay(date = new Date(), zone?: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone,
  }).formatToParts(date);
  const part = (key: string) => parts.find(({ type }) => type === key)?.value ?? '';
  return [part('year'), part('month'), part('day')].join('-');
}

export function studyStamp(date = new Date(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone): Stamp {
  return { at: date.toISOString(), day: localDay(date, zone), zone };
}

export function addDays(day: string, amount: number): string {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(earlier: string, later: string): number {
  return Math.round((Date.parse(later) - Date.parse(earlier)) / 86_400_000);
}

export function promotionDayPassed(previous: Stamp | null, current: Stamp): boolean {
  if (!previous) return true;
  const previousDate = new Date(previous.at);
  const currentDate = new Date(current.at);
  return currentDate > previousDate && current.day > localDay(previousDate, current.zone)
    && localDay(currentDate, previous.zone) > previous.day;
}
