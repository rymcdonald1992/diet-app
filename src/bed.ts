// Bedtime: target, logging "I'm in bed", Apple Health sleep, and how late you were.
import { addDays, hmToMin, toISODate } from './calc';
import { AppData } from './types';

/** Which night a moment belongs to: before noon counts as the previous evening's night. */
export function nightOf(d: Date): string {
  const day = toISODate(d);
  return d.getHours() < 12 ? addDays(day, -1) : day;
}

/** Minutes since noon of the night's evening, so 11 PM (660) and 1 AM (780) compare correctly. */
const sinceNoon = (min: number) => (min < 12 * 60 ? min + 24 * 60 : min) - 12 * 60;

export type Bedtime = { at: Date; source: 'tap' | 'health'; lateMin: number; sleepMin: number | null };

/** When you went to bed on a night: your "I'm in bed" tap, else when Apple Health says you fell asleep. */
export function bedtimeFor(data: AppData, night: string): Bedtime | null {
  const tap = data.bedLog[night];
  const sl = data.health.sleep[night];
  const iso = tap ?? sl?.asleep;
  if (!iso) return null;
  const at = new Date(iso);
  const target = sinceNoon(hmToMin(data.reminders.bedTime));
  const actual = sinceNoon(at.getHours() * 60 + at.getMinutes());
  return { at, source: tap ? 'tap' : 'health', lateMin: actual - target, sleepMin: sl?.minutes ?? null };
}

/** 10 minutes' grace, then about a letter grade per 7–8 minutes late (25 min → B, 40 min → D, 55+ → F). */
export function bedScore(lateMin: number): number {
  if (lateMin <= 10) return 100;
  return Math.max(0, 100 - (lateMin - 10) * (4 / 3));
}

export const onTime = (b: Bedtime | null) => !!b && b.lateMin <= 10;

export function logBed(d: AppData, when: Date): AppData {
  return { ...d, bedLog: { ...d.bedLog, [nightOf(when)]: when.toISOString() } };
}

export function unlogBed(d: AppData, night: string): AppData {
  const bedLog = { ...d.bedLog };
  delete bedLog[night];
  return { ...d, bedLog };
}

export function fmtDuration(min: number): string {
  return `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`;
}
