// Your workout program: sessions in order (week 1 day 1, week 1 day 2, …). The next session is the first one
// you haven't done, so a missed day just moves everything along instead of skipping a workout.
import { addDays, weekStart } from './calc';
import { AppData, Program, ProgramDay, ProgramLog, ProgramSet } from './types';

export const dayKey = (d: Pick<ProgramDay, 'week' | 'day'>) => `${d.week}-${d.day}`;

export const sortDays = (days: ProgramDay[]) => [...days].sort((a, b) => a.week - b.week || a.day - b.day);

/**
 * The sessions you actually do, in order. For the 15 the 7th session of every week (abs & butt) is left out, since
 * abs are done every day: after Day 6 comes next week's Day 1. Its sessions stay in the program, just not scheduled.
 */
export function activeDays(data: AppData): ProgramDay[] {
  const days = sortDays(data.program?.days ?? []);
  if (data.programDropDay7 === false) return days;
  const pos = new Map<number, number>();
  return days.filter((d) => {
    const i = pos.get(d.week) ?? 0;
    pos.set(d.week, i + 1);
    return i !== 6;
  });
}

/** Add newly read sessions to a program: a session with the same week and day is replaced. */
export type Slot = 'fifteen' | 'forearms';

/**
 * The data as one program sees it: for Forearms, its own program, log, drafts and swaps sit in the program* fields,
 * so every program helper (and the program card) works the same for both. toSlot writes such a view back.
 */
export function slotView(data: AppData, slot: Slot): AppData {
  if (slot === 'fifteen') return data;
  const f = data.forearms ?? { log: {} };
  return { ...data, programDropDay7: false, program: f.program, programLog: f.log, programDouble: f.double, programExtras: f.extras ?? [], programSwaps: f.swaps, programDraft: f.draft };
}

export function toSlot(data: AppData, view: AppData, slot: Slot): AppData {
  if (slot === 'fifteen') return view;
  const { program, programLog, programDouble, programExtras, programSwaps, programDraft, ...rest } = view;
  return {
    ...rest,
    programDropDay7: data.programDropDay7,
    program: data.program,
    programLog: data.programLog,
    programDouble: data.programDouble,
    programExtras: data.programExtras,
    programSwaps: data.programSwaps,
    programDraft: data.programDraft,
    forearms: { program, log: programLog, double: programDouble, extras: programExtras, swaps: programSwaps, draft: programDraft },
  };
}

export function mergeDays(old: ProgramDay[], add: ProgramDay[]): ProgramDay[] {
  const map = new Map(old.map((d) => [dayKey(d), d]));
  for (const d of add) map.set(dayKey(d), d);
  return sortDays([...map.values()]);
}

export type ProgramStatus = {
  program: Program;
  today: ProgramDay | null; // done today (shown as done), else the next session
  next: ProgramDay | null; // the next session not done yet (tomorrow's, once today's is done)
  doneToday: boolean;
  done: number;
  total: number;
  weeks: number;
  finished: boolean;
};

export function programStatus(data: AppData, date: string): ProgramStatus | null {
  const p = data.program;
  if (!p) return null;
  const days = activeDays(data);
  const log = data.programLog;
  // A session passed over with "Skip to the next day" isn't a workout done: today's is the next one after it.
  const doneTodayDay = days.find((d) => log[dayKey(d)]?.date === date && !log[dayKey(d)]?.skipped) ?? null;
  const next = days.find((d) => !log[dayKey(d)]) ?? null;
  const done = days.filter((d) => log[dayKey(d)]).length;
  return {
    program: p,
    today: doneTodayDay ?? next,
    next,
    doneToday: !!doneTodayDay,
    done,
    total: days.length,
    weeks: p.days.reduce((m, d) => Math.max(m, d.week), 0),
    finished: !next && !doneTodayDay,
  };
}

/** Sessions passed over with "Skip to the next day": once a week, Monday to Sunday. */
export const SKIPS_PER_WEEK = 1;

/** Skips used in the Monday-Sunday week of `date`. */
export function skipsInWeek(data: AppData, date: string): number {
  const mon = weekStart(date);
  const sun = addDays(mon, 6);
  return Object.values(data.programLog).filter((l) => l.skipped && l.date >= mon && l.date <= sun).length;
}

/** The session skipped today, if any (so it can be undone). */
export function skippedToday(data: AppData, date: string): ProgramDay | null {
  const p = data.program;
  if (!p) return null;
  return sortDays(p.days).find((d) => data.programLog[dayKey(d)]?.skipped && data.programLog[dayKey(d)]?.date === date) ?? null;
}

/** "25 lb × 12", "25 lb", "× 12", or '' from what was typed (older free-text notes are shown as they are). */
export function fmtSet(weight: string | undefined, reps: string | undefined, unit: string): string {
  const w = (weight ?? '').trim();
  const r = (reps ?? '').trim();
  const wTxt = w ? (/^[\d.,]+$/.test(w) ? `${w} ${unit}` : w) : '';
  return [wTxt, r ? `× ${r}` : ''].filter(Boolean).join(' ');
}

const filled = (x: ProgramSet) => !!(x.w.trim() || x.r.trim());

/** Every set logged for exercise `i` (sessions logged before sets existed count as one set). */
export function setsOf(l: ProgramLog | undefined, i: number): ProgramSet[] {
  if (!l) return [];
  const sets = l.sets?.[i] ?? [{ w: l.weights[i] ?? '', r: l.reps?.[i] ?? '' }];
  return sets.filter(filled);
}

/** "25 lb × 12, 25 lb × 12, 30 lb × 10"; identical sets are grouped: "3 sets of 25 lb × 12". */
export function fmtSets(sets: ProgramSet[], unit: string): string {
  const parts = sets.map((x) => fmtSet(x.w, x.r, unit)).filter(Boolean);
  if (parts.length > 1 && parts.every((x) => x === parts[0])) return `${parts.length} sets of ${parts[0]}`;
  return parts.join(', ');
}

/** How many sets the program asks for: "3 × 12" → 3, "4 sets of 8" → 4; otherwise 1. */
export function plannedSets(detail: string): number {
  const m = detail.match(/(\d+)\s*(?:sets?\b|rounds?\b|[x×](?=\s*\d))/i);
  const n = m ? parseInt(m[1], 10) : 1;
  return Math.min(10, Math.max(1, n || 1));
}

/** Target reps from the program, for the reps box hint: "3 × 12" → "12", "3 x 8-10" → "8-10". */
export function targetReps(detail: string): string {
  const m =
    detail.match(/\d+\s*[x×]\s*(\d+(?:\s*[-–]\s*\d+)?)/i) ??
    detail.match(/sets?\s+of\s+(\d+(?:\s*[-–]\s*\d+)?)/i) ??
    detail.match(/(\d+(?:\s*[-–]\s*\d+)?)\s*reps?\b/i);
  return m ? m[1].replace(/\s/g, '') : '';
}

/** The exercise actually done in a session's slot: a swap if you picked one, else the program's. */
export function exName(data: AppData, d: ProgramDay, i: number): string {
  return data.programSwaps?.[dayKey(d)]?.[i] ?? d.exercises[i]?.name ?? '';
}

/** Every exercise in the program (A–Z), for swapping one in. */
export function allExercises(data: AppData): string[] {
  const seen = new Map<string, string>();
  for (const d of data.program?.days ?? []) for (const e of d.exercises) if (e.name.trim()) seen.set(e.name.trim().toLowerCase(), e.name.trim());
  for (const n of data.programExtras ?? []) if (n.trim()) seen.set(n.trim().toLowerCase(), n.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/** What you did for an exercise the last time it came up (before this session). */
export function lastSets(data: AppData, exercise: string, before: ProgramDay): ProgramSet[] {
  const p = data.program;
  if (!p) return [];
  const name = exercise.trim().toLowerCase();
  const days = sortDays(p.days).filter((d) => d.week < before.week || (d.week === before.week && d.day < before.day));
  for (const d of days.reverse()) {
    const l = data.programLog[dayKey(d)];
    if (!l) continue;
    const i = d.exercises.findIndex((_, j) => exName(data, d, j).trim().toLowerCase() === name);
    const sets = i >= 0 ? setsOf(l, i) : [];
    if (sets.length) return sets;
  }
  return [];
}

export function lastTime(data: AppData, exercise: string, before: ProgramDay, unit: string): string | null {
  return fmtSets(lastSets(data, exercise, before), unit) || null;
}

export type ExerciseHistory = { name: string; entries: { date: string; week: number; day: number; sets: ProgramSet[] }[] };

/** Every exercise in the program (A–Z) with what you logged for it, newest first. */
export function exerciseHistory(data: AppData): ExerciseHistory[] {
  const p = data.program;
  if (!p) return [];
  const map = new Map<string, ExerciseHistory>();
  for (const d of sortDays(p.days)) {
    const l = data.programLog[dayKey(d)];
    d.exercises.forEach((_, i) => {
      const nm = exName(data, d, i).trim();
      const key = nm.toLowerCase();
      const h = map.get(key) ?? { name: nm, entries: [] };
      const sets = setsOf(l, i);
      if (l && sets.length) h.entries.push({ date: l.date, week: d.week, day: d.day, sets });
      map.set(key, h);
    });
  }
  return [...map.values()].map((h) => ({ ...h, entries: h.entries.reverse() })).sort((a, b) => a.name.localeCompare(b.name));
}
