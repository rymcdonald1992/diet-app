import { isEaten, plannedFor } from './actions';
import { addDays, calorieTarget, sumMacros, today } from './calc';
import { tasksFor } from './tasks';
import { bedtimeFor, onTime } from './bed';
import { waterGoalMl } from './water';
import { AppData, MEALS } from './types';

export type StreakKind = 'target' | 'logged' | 'water' | 'habits' | 'plan' | 'tasks' | 'bed';

export const STREAKS: { kind: StreakKind; label: string; emoji: string; hint: string }[] = [
  { kind: 'tasks', label: 'Did it all', emoji: '🏆', hint: 'Ticked off everything on the “Did you do it?” list' },
  { kind: 'bed', label: 'Bed on time', emoji: '🛏️', hint: 'In bed by your bedtime (10 min grace)' },
  { kind: 'target', label: 'On target', emoji: '🎯', hint: 'Logged food and stayed under your calorie target' },
  { kind: 'plan', label: 'Followed plan', emoji: '📅', hint: 'Ticked off every planned food for the day' },
  { kind: 'logged', label: 'Logged food', emoji: '📝', hint: 'Logged at least one food' },
  { kind: 'water', label: 'Water goal', emoji: '💧', hint: 'Hit your daily water goal' },
  { kind: 'habits', label: 'All habits', emoji: '✅', hint: 'Checked off every daily habit' },
];

export type Streak = { current: number; best: number; todayDone: boolean };

export function dayMet(data: AppData, kind: StreakKind, date: string, target: number): boolean {
  switch (kind) {
    case 'logged':
      return data.entries.some((e) => e.date === date);
    case 'target': {
      const items = data.entries.filter((e) => e.date === date);
      if (!items.length) return false;
      return sumMacros(items).calories <= target;
    }
    case 'water':
      return (data.water[date] ?? 0) >= waterGoalMl(data);
    case 'habits': {
      const habits = data.profile.habits;
      if (!habits.length) return false;
      const done = data.habitsDone[date] ?? [];
      return habits.every((h) => done.includes(h));
    }
    case 'bed':
      return onTime(bedtimeFor(data, date));
    case 'tasks': {
      const tasks = tasksFor(data, date);
      return tasks.length > 0 && tasks.every((x) => x.done);
    }
    case 'plan': {
      const items = MEALS.flatMap((m) => plannedFor(data, date, m));
      return items.length > 0 && items.every((i) => isEaten(data, date, i.id));
    }
  }
}

function earliestDate(data: AppData): string | null {
  const dates = [
    ...data.entries.map((e) => e.date),
    ...Object.keys(data.water),
    ...Object.keys(data.habitsDone),
    ...Object.keys(data.planEaten),
    ...Object.keys(data.tasksDone),
    ...Object.keys(data.bedLog),
    ...data.weighIns.map((w) => w.date),
  ];
  return dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
}

export function computeStreak(data: AppData, kind: StreakKind): Streak {
  const t = today();
  const target = calorieTarget(data);
  const todayDone = dayMet(data, kind, t, target);

  // Current: today counts if done; otherwise the streak is still alive from yesterday.
  let current = 0;
  let d = todayDone ? t : addDays(t, -1);
  while (dayMet(data, kind, d, target)) {
    current++;
    d = addDays(d, -1);
  }

  let best = current;
  const start = earliestDate(data);
  if (start) {
    let run = 0;
    for (let x = start; x <= t; x = addDays(x, 1)) {
      if (dayMet(data, kind, x, target)) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
  }
  return { current, best, todayDone };
}

/** Last `n` days (oldest first) for a mini calendar strip. */
export function recentDays(data: AppData, kind: StreakKind, n: number): { date: string; met: boolean }[] {
  const target = calorieTarget(data);
  const t = today();
  return Array.from({ length: n }, (_, i) => {
    const date = addDays(t, i - n + 1);
    return { date, met: dayMet(data, kind, date, target) };
  });
}
