// Sports from Apple Calendar: every event in the calendar you pick (by default one called "Sports")
// counts as a sport that day. Used by the walk lock (no walk lock on sport days) and the Monday lock
// (put this week's sports in your calendar first).
import { Platform } from 'react-native';
import { addDays, today, weekdayOf } from './calc';
import type { AppData, SportsCal } from './types';
import { workoutsOn } from './water';

type Cal = typeof import('expo-calendar');

async function mod(): Promise<Cal | null> {
  if (Platform.OS !== 'ios') return null;
  try {
    return await import('expo-calendar');
  } catch {
    return null; // not in this build of the app
  }
}

/** Monday of the week a date is in (weeks run Monday to Sunday). */
export function mondayOf(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** Sport events on a day: from Apple Calendar, plus the weekly Workouts list on the Me tab. */
export function sportsOn(data: AppData, date: string): string[] {
  return [...(data.sports.days[date] ?? []), ...workoutsOn(data, date).map((w) => w.name)];
}

/** This week's (Monday to Sunday) calendar sports, by date. */
export function weekSports(data: AppData, date = today()): { date: string; titles: string[] }[] {
  const mon = mondayOf(date);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i)).map((d) => ({ date: d, titles: data.sports.days[d] ?? [] }));
}

/** The week's sports are planned: something is in the calendar for it, or you said there are none. */
export function weekPlanned(data: AppData, date = today()): boolean {
  return data.sports.noneWeeks.includes(mondayOf(date)) || weekSports(data, date).some((d) => d.titles.length > 0);
}

export type CalAccess = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export async function calendarAccess(ask = false): Promise<CalAccess> {
  const m = await mod();
  if (!m) return 'unavailable';
  try {
    const r = ask ? await m.requestCalendarPermissions() : await m.getCalendarPermissions();
    return r.granted ? 'granted' : r.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function listCalendars(): Promise<{ id: string; title: string; color: string }[]> {
  const m = await mod();
  if (!m) return [];
  const cals = await m.getCalendars(m.EntityTypes.EVENT);
  return cals.map((c) => ({ id: c.id, title: c.title, color: c.color ?? '#888' })).sort((a, b) => a.title.localeCompare(b.title));
}

/** Makes a "Sports" calendar next to your default one (iCloud if that's where it lives). */
export async function createSportsCalendar(): Promise<{ id: string; title: string } | null> {
  const m = await mod();
  if (!m) return null;
  const source = m.getDefaultCalendarSync().source;
  const cal = await m.createCalendar({ title: 'Sports', color: '#16A34A', entityType: m.EntityTypes.EVENT, sourceId: source.id, source, name: 'Sports' });
  return { id: cal.id, title: cal.title };
}

const localISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Reads the chosen calendar from this week's Monday to two weeks ahead: date → event titles. Null if it can't. */
export async function readSportsDays(s: SportsCal): Promise<Record<string, string[]> | null> {
  if (!s.calendarId) return null;
  const m = await mod();
  if (!m) return null;
  if ((await calendarAccess()) !== 'granted') return null;
  const first = mondayOf(today());
  const [y, mo, d] = first.split('-').map(Number);
  const start = new Date(y, mo - 1, d);
  const end = new Date(y, mo - 1, d + 21);
  const words = s.words
    .split(',')
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  const events = await m.listEvents([s.calendarId], start, end);
  const out: Record<string, string[]> = {};
  for (const e of events) {
    const title = (e.title || 'Sport').trim();
    if (words.length && !words.some((w) => title.toLowerCase().includes(w))) continue;
    const s0 = new Date(e.startDate);
    // An all-day or multi-day event covers every day it touches; its end is exclusive at midnight.
    const e0 = new Date(new Date(e.endDate).getTime() - 1);
    for (let day = localISO(s0), i = 0; day <= localISO(e0) && i < 21; day = addDays(day, 1), i++) {
      (out[day] ??= []).includes(title) || out[day].push(title);
    }
  }
  return out;
}

/** Applies a calendar reading, keeping days before this week's Monday (history). Same object back if nothing changed. */
export function applySportsDays(d: AppData, days: Record<string, string[]>): AppData {
  const first = mondayOf(today());
  const kept = Object.fromEntries(Object.entries(d.sports.days).filter(([k]) => k < first && k >= addDays(first, -60)));
  const next = { ...kept, ...days };
  if (JSON.stringify(next) === JSON.stringify(d.sports.days)) return d;
  return { ...d, sports: { ...d.sports, days: next, syncedAt: Date.now() } };
}
