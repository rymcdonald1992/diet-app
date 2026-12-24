// Prescription: every other weekday (weekends don't count) from a start date, e.g. Mon, Wed, Fri, Tue, Thu, Mon…
import { addDays, weekdayOf } from './calc';
import { AppData } from './types';

const isWeekday = (date: string) => {
  const w = weekdayOf(date);
  return w >= 1 && w <= 5;
};

/** Weekdays from `from` up to (not including) `to`. */
function weekdaysBetween(from: string, to: string): number {
  let n = 0;
  for (let d = from; d < to; d = addDays(d, 1)) if (isWeekday(d)) n++;
  return n;
}

export function isRxDay(data: AppData, date: string): boolean {
  const r = data.reminders;
  if (!r.rx || date < r.rxStart || !isWeekday(date)) return false;
  return weekdaysBetween(r.rxStart, date) % 2 === 0;
}

/** The next prescription day strictly after `date`. */
export function nextRxDay(data: AppData, date: string): string | null {
  if (!data.reminders.rx) return null;
  for (let d = addDays(date, 1), i = 0; i < 30; d = addDays(d, 1), i++) if (isRxDay(data, d)) return d;
  return null;
}

/** The next `n` prescription days from `date` (inclusive). */
export function rxDays(data: AppData, date: string, n: number): string[] {
  const out: string[] = [];
  for (let d = date, i = 0; out.length < n && i < 60; d = addDays(d, 1), i++) if (isRxDay(data, d)) out.push(d);
  return out;
}
