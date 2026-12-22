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

/** What you wrote for an exercise the last time it came up (before this session). */
export function lastTime(data: AppData, exercise: string, before: ProgramDay): string | null {
  const p = data.program;
  if (!p) return null;
  const name = exercise.trim().toLowerCase();
  const days = sortDays(p.days).filter((d) => d.week < before.week || (d.week === before.week && d.day < before.day));
  for (const d of days.reverse()) {
    const l = data.programLog[dayKey(d)];
    if (!l) continue;
    const i = d.exercises.findIndex((e) => e.name.trim().toLowerCase() === name);
    if (i >= 0 && l.weights[i]?.trim()) return l.weights[i].trim();
  }
  return null;
}
