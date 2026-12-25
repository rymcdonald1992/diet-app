// Your workout program: sessions in order (week 1 day 1, week 1 day 2, …). The next session is the first one
// you haven't done, so a missed day just moves everything along instead of skipping a workout.
import { AppData, Program, ProgramDay } from './types';

export const dayKey = (d: Pick<ProgramDay, 'week' | 'day'>) => `${d.week}-${d.day}`;

export const sortDays = (days: ProgramDay[]) => [...days].sort((a, b) => a.week - b.week || a.day - b.day);

/** Add newly read sessions to a program: a session with the same week and day is replaced. */
export function mergeDays(old: ProgramDay[], add: ProgramDay[]): ProgramDay[] {
  const map = new Map(old.map((d) => [dayKey(d), d]));
  for (const d of add) map.set(dayKey(d), d);
  return sortDays([...map.values()]);
}

export type ProgramStatus = {
  program: Program;
  today: ProgramDay | null; // done today (shown as done), else the next session
  doneToday: boolean;
  done: number;
  total: number;
  weeks: number;
  finished: boolean;
};

export function programStatus(data: AppData, date: string): ProgramStatus | null {
  const p = data.program;
  if (!p) return null;
  const days = sortDays(p.days);
  const log = data.programLog;
  const doneTodayDay = days.find((d) => log[dayKey(d)]?.date === date) ?? null;
  const next = days.find((d) => !log[dayKey(d)]) ?? null;
  const done = days.filter((d) => log[dayKey(d)]).length;
  return {
    program: p,
    today: doneTodayDay ?? next,
    doneToday: !!doneTodayDay,
    done,
    total: days.length,
    weeks: days.reduce((m, d) => Math.max(m, d.week), 0),
    finished: !next && !doneTodayDay,
  };
}

/** "25 lb × 12", "25 lb", "× 12", or '' from what was typed (older free-text notes are shown as they are). */
export function fmtSet(weight: string | undefined, reps: string | undefined, unit: string): string {
  const w = (weight ?? '').trim();
  const r = (reps ?? '').trim();
  const wTxt = w ? (/^[\d.,]+$/.test(w) ? `${w} ${unit}` : w) : '';
  return [wTxt, r ? `× ${r}` : ''].filter(Boolean).join(' ');
}

/** What you did for an exercise the last time it came up (before this session). */
export function lastTime(data: AppData, exercise: string, before: ProgramDay, unit: string): string | null {
  const p = data.program;
  if (!p) return null;
  const name = exercise.trim().toLowerCase();
  const days = sortDays(p.days).filter((d) => d.week < before.week || (d.week === before.week && d.day < before.day));
  for (const d of days.reverse()) {
    const l = data.programLog[dayKey(d)];
    if (!l) continue;
    const i = d.exercises.findIndex((e) => e.name.trim().toLowerCase() === name);
    const txt = i >= 0 ? fmtSet(l.weights[i], l.reps?.[i], unit) : '';
    if (txt) return txt;
  }
  return null;
}

export type ExerciseHistory = { name: string; entries: { date: string; week: number; day: number; weight: string; reps: string }[] };

/** Every exercise in the program (A–Z) with what you logged for it, newest first. */
export function exerciseHistory(data: AppData): ExerciseHistory[] {
  const p = data.program;
  if (!p) return [];
  const map = new Map<string, ExerciseHistory>();
  for (const d of sortDays(p.days)) {
    const l = data.programLog[dayKey(d)];
    d.exercises.forEach((e, i) => {
      const key = e.name.trim().toLowerCase();
      const h = map.get(key) ?? { name: e.name.trim(), entries: [] };
      if (l && ((l.weights[i] ?? '').trim() || (l.reps?.[i] ?? '').trim()))
        h.entries.push({ date: l.date, week: d.week, day: d.day, weight: l.weights[i] ?? '', reps: l.reps?.[i] ?? '' });
      map.set(key, h);
    });
  }
  return [...map.values()].map((h) => ({ ...h, entries: h.entries.reverse() })).sort((a, b) => a.name.localeCompare(b.name));
}
