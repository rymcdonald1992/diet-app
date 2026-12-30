// "No BS 6-Pack Formula" ab program: two foundational workouts and four trigger sessions a week, in a
// 6-week cycle (Phase I weeks 1-3, Phase II weeks 4-6, then back to Phase I). Dates are the phone's local
// time (Toronto). The start date lives in locks.absStart so the lock guard covers it like any lock setting.
import { addDays, today, weekdayOf } from './calc';
import { AbsKind, AbsSession, AppData } from './types';

export type AbsExercise = { name: string; sets: number; target: string; unit: 'reps' | 'sec' };
export type AbsGroup = { title?: string; note?: string; exercises: AbsExercise[] };
export type AbsWorkout = { title: string; notes: string; groups: AbsGroup[] };

const ex = (name: string, sets: number, target: string, unit: 'reps' | 'sec' = 'reps'): AbsExercise => ({ name, sets, target, unit });

const P1_NOTES = 'Rest 1-2 min between sets. Slow tempo, full range of motion. Don’t go to failure.';
const P2_NOTES = 'No rest inside a superset, 1-2 min between supersets. Faster, constant tempo. Don’t go to failure.';

export const FOUNDATIONAL: Record<1 | 2, Record<'f1' | 'f2', AbsWorkout>> = {
  1: {
    f1: {
      title: 'Foundational Workout 1',
      notes: P1_NOTES,
      groups: [{ exercises: [ex('Roman Chair Sit-Ups', 3, '10-12'), ex('Reverse Crunch', 3, '10-12'), ex('Active Planks', 2, '10-12'), ex('Kneeling Ab Wheel Roll-Outs', 2, '10-12')] }],
    },
    f2: {
      title: 'Foundational Workout 2',
      notes: P1_NOTES,
      groups: [{ exercises: [ex('Hanging Leg Raises', 3, '8-12'), ex('Long Lever Ball Crunches', 3, '10-20'), ex('Cable Twists', 2, '12-20'), ex('Ab Wheel Planks', 1, '20-60 sec', 'sec')] }],
    },
  },
  2: {
    f1: {
      title: 'Foundational Workout 1',
      notes: P2_NOTES,
      groups: [
        {
          title: 'Superset',
          note: 'Go through the exercises back to back, then rest 1-2 min. Each exercise’s sets show how many rounds it’s in.',
          exercises: [ex('Roman Chair Sit-Ups', 3, '16-25'), ex('Reverse Crunch', 3, '16-25'), ex('Kneeling Ab Wheel Roll-Outs', 1, '16-25'), ex('Active Planks', 1, '16-25')],
        },
      ],
    },
    f2: {
      title: 'Foundational Workout 2',
      notes: P2_NOTES,
      groups: [
        { title: 'Superset 1', exercises: [ex('Hanging Leg Raises', 2, '12-25'), ex('Long Lever Ball Crunches', 2, '16-25'), ex('Kneeling Angled Ab Wheel Roll-Outs', 1, '16-25')] },
        { title: 'Superset 2', exercises: [ex('Active Planks', 2, '16-25'), ex('Cable Twists', 2, '16-25'), ex('Ab Wheel Planks', 2, '20-60 sec', 'sec')] },
      ],
    },
  },
};

export const TRIGGER_OPTIONS: { name: string; target: string }[] = [
  { name: 'Crunches', target: '15-20 reps' },
  { name: 'Side Crunches', target: '8-12 reps' },
  { name: 'Plank', target: '20-60 sec' },
  { name: 'Kneeling Ab Wheel Roll-Outs', target: '8-12 reps' },
];
export const TRIGGER_NOTES = 'Pick any 3, back to back as a circuit, 1-3 rounds, under 5 minutes. Low intensity, not to failure.';

/** 0 = Sunday … 6 = Saturday. */
const BY_WEEKDAY: (AbsKind | 'rest')[] = ['trigger', 'trigger', 'rest', 'f1', 'trigger', 'trigger', 'f2'];
export const LOCK_TIME: Record<AbsKind, string> = { f1: '17:00', f2: '17:00', trigger: '12:00' };
export const KIND_LABEL: Record<AbsKind, string> = { f1: 'Foundational Workout 1', f2: 'Foundational Workout 2', trigger: 'Trigger session' };

const dayNo = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);

/** The first Wednesday on or after a date. */
export function firstWednesday(from = today()): string {
  let d = from;
  while (weekdayOf(d) !== 3) d = addDays(d, 1);
  return d;
}

export type AbsDay = {
  started: boolean; // false before the start date: nothing due
  kind: AbsKind | 'rest';
  week: number; // 1-6 inside the cycle
  phase: 1 | 2;
  cycle: number; // 1, 2, 3… times through the 6 weeks
  phaseWeek: number; // 1-3 inside the phase
};

export function absDay(data: AppData, date: string): AbsDay {
  const start = data.locks.absStart || firstWednesday();
  const diff = dayNo(date) - dayNo(start);
  const w = Math.max(0, Math.floor(diff / 7));
  const week = (w % 6) + 1;
  const phase: 1 | 2 = week <= 3 ? 1 : 2;
  return { started: diff >= 0, kind: diff >= 0 ? BY_WEEKDAY[weekdayOf(date)] : 'rest', week, phase, cycle: Math.floor(w / 6) + 1, phaseWeek: phase === 1 ? week : week - 3 };
}

export const sessionsOn = (data: AppData, date: string): AbsSession[] => (data.abs?.log ?? []).filter((s) => s.date === date);

/** What's due on a date, and whether it's been logged. */
export function absDue(data: AppData, date: string): { kind: AbsKind; done: boolean; lockAt: string } | null {
  const d = absDay(data, date);
  if (!d.started || d.kind === 'rest') return null;
  const kind = d.kind;
  const done = sessionsOn(data, date).some((s) => (kind === 'trigger' ? s.kind === 'trigger' : s.kind === kind));
  return { kind, done, lockAt: LOCK_TIME[kind] };
}

/** The next date on or after `from` whose session is of one of these kinds. */
export function nextDayOf(data: AppData, from: string, kinds: AbsKind[]): string | undefined {
  for (let d = from, i = 0; i < 14; d = addDays(d, 1), i++) {
    const k = absDay(data, d);
    if (k.started && k.kind !== 'rest' && kinds.includes(k.kind)) return d;
  }
  return undefined;
}

export const PHASE_NAME: Record<1 | 2, string> = { 1: 'Phase I', 2: 'Phase II' };

/** How-to videos, by exercise name (shown at the bottom of the Abs tab and next to the exercise). Add more here. */
export const ABS_VIDEOS: { name: string; url: string }[] = [
  { name: 'Roman Chair Sit-Ups', url: 'https://www.youtube.com/watch?v=QlCZYuOa6jg' },
  { name: 'Reverse Crunch', url: 'https://www.youtube.com/watch?v=XY8KzdDcMFg' },
  { name: 'Active Planks', url: 'https://www.youtube.com/watch?v=NEuK4wB5KIA&t=60s' }, // starts at 1:00
  { name: 'Kneeling Ab Wheel Roll-Outs', url: 'https://www.youtube.com/watch?v=rqiTPdK1c_I&t=65s' }, // starts at 1:05
];
export const absVideo = (name: string) => ABS_VIDEOS.find((v) => v.name.toLowerCase() === name.toLowerCase())?.url;
