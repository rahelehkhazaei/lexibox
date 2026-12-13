import { addDays, daysBetween, promotionDayPassed } from './dates';
import type { AttemptEvent, Grade, ReviewEvent, ReviewState, Stamp } from './model';

export const intervals = [1, 2, 4, 7, 14] as const;

export function isDue(review: ReviewState | undefined, day: string): boolean {
  return !review || review.dueDay <= day;
}

export function priority(review: ReviewState | undefined, day: string): number {
  if (!review) return 50;
  if (!isDue(review, day)) return review.lapses;
  return 100 + daysBetween(review.dueDay, day) * 2 + Math.min(review.lapses, 20) * 3;
}

export function schedule(previous: ReviewState | undefined, attempt: AttemptEvent, grade: Grade, now: Stamp) {
  const effectiveGrade = attempt.evaluation.correct ? grade : 'again';
  const base = previous?.box ?? 1;
  let box = base;
  let dueDay = previous?.dueDay ?? now.day;
  let lastPromotion = previous?.lastPromotion ?? null;
  let lapses = previous?.lapses ?? 0;
  const eligible = attempt.first && !attempt.assisted && isDue(previous, attempt.stamp.day)
    && isDue(previous, now.day) && (!previous || attempt.stamp.at >= previous.lastReviewed.at);
  let advanced = false;

  if (effectiveGrade === 'again') {
    box = 1;
    dueDay = addDays(now.day, 1);
    lapses++;
  } else if (eligible && effectiveGrade === 'hard') {
    dueDay = addDays(now.day, Math.max(1, Math.floor(intervals[box - 1] / 2)));
  } else if (eligible && promotionDayPassed(lastPromotion, attempt.stamp) && promotionDayPassed(lastPromotion, now)) {
    box = Math.min(5, base + 1);
    advanced = box > base;
    lastPromotion = now;
    dueDay = addDays(now.day, intervals[box - 1]);
  }

  const state: ReviewState = { entryId: attempt.entryId, mode: attempt.mode, box, dueDay, lastPromotion, lapses, lastReviewed: now };
  const event: ReviewEvent = {
    id: crypto.randomUUID(), kind: 'review', attemptId: attempt.id, entryId: attempt.entryId,
    mode: attempt.mode, stamp: now, grade: effectiveGrade, before: previous?.box ?? null,
    after: box, dueDay, advanced,
  };
  return { state, event };
}
