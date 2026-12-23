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

export type Bedtime = { at: Date; source: 'tap' | 'health'; target: string; grace: number; lateMin: number; sleepMin: number | null };

/**
 * A night's bedtime. Apple Health (your watch) comes first: when you fell asleep, against "asleep by" (11 PM),
 * no grace. Without watch sleep, your "I'm in bed" tap against your in-bed time, with 10 minutes' grace.
 */
export function bedtimeFor(data: AppData, night: string): Bedtime | null {
  const tap = data.bedLog[night];
  const sl = data.health.sleep[night];
  const health = !!sl?.asleep;
  const iso = health ? sl!.asleep : tap;
  if (!iso) return null;
  const at = new Date(iso);
  const targetHm = health ? (data.reminders.sleepBy ?? '23:00') : data.reminders.bedTime;
  const actual = sinceNoon(at.getHours() * 60 + at.getMinutes());
  return { at, source: health ? 'health' : 'tap', target: targetHm, grace: health ? 0 : 10, lateMin: actual - sinceNoon(hmToMin(targetHm)), sleepMin: sl?.minutes ?? null };
}

/** On time (within the grace) = 100, then about a letter grade per 7–8 minutes late (15 min late → B, 30 → D, 45+ → F). */
export function bedScore(lateMin: number, grace = 10): number {
  if (lateMin <= grace) return 100;
  return Math.max(0, 100 - (lateMin - grace) * (4 / 3));
}

export const onTime = (b: Bedtime | null) => !!b && b.lateMin <= b.grace;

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
