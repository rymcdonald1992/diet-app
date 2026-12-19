// Daily calorie deficit: what you burned (resting + active + workouts your watch can't see) minus what you logged.
import { addDays, bmr, currentWeightKg, sumMacros, tdee, today, workoutKcal } from './calc';
import { AppData } from './types';
import { workoutsOn } from './water';

export type DayBalance = {
  date: string;
  eaten: number;
  /** Calories logged that day (false: nothing logged, so the deficit means little). */
  logged: boolean;
  resting: number;
  /** 'apple': Apple Health's Resting Energy ('apple-avg': its recent average, for today); 'formula': from your stats. */
  restingSource: 'apple' | 'apple-avg' | 'formula';
  /** Active calories: Apple Health for that day, or the activity-level estimate. */
  active: number;
  /** Workouts the watch can't see that you ticked off in "Did you do it?" that day. */
  workouts: { name: string; emoji: string; kcal: number }[];
  /** Ones scheduled that day but not ticked off (not counted). */
  unticked: { name: string; emoji: string; kcal: number }[];
  burned: number;
  /** burned − eaten: positive is a deficit, negative a surplus. */
  deficit: number;
  /** 'health' when Apple Health had that day's active calories, else an estimate. */
  source: 'health' | 'estimate';
  /** Today: the day isn't over, so burn keeps going up. */
  partial: boolean;
};

const KCAL_PER_LB = 3500;
const KCAL_PER_KG = 7700;

/** What a deficit means in body fat, e.g. "≈ 0.4 lb of fat". */
export function fatEquivalent(kcal: number, units: AppData['profile']['units']): string {
  const v = units === 'imperial' ? kcal / KCAL_PER_LB : kcal / KCAL_PER_KG;
  return `≈ ${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)} ${units === 'imperial' ? 'lb' : 'kg'} of fat`;
}

export function dayBalance(data: AppData, date: string): DayBalance {
  const t = today();
  const partial = date === t;
  const kg = currentWeightKg(data);
  const entries = data.entries.filter((e) => e.date === date);
  const eaten = Math.round(sumMacros(entries).calories);
  const h = data.health;
  const formula = bmr(data.profile, kg);
  // Apple's Resting Energy, when the Watch recorded most of the day (a day it was off for hours would count low).
  const appleOn = (d: string) => {
    const v = h.connected ? h.resting?.[d] : undefined;
    return v && v >= formula * 0.75 ? v : undefined;
  };
  let restingSource: DayBalance['restingSource'] = 'formula';
  let restingKcal = formula;
  if (!partial && appleOn(date)) {
    restingKcal = appleOn(date)!;
    restingSource = 'apple';
  } else if (partial) {
    // Today's resting total isn't in yet, so use the average of your recent full days.
    const recent = Array.from({ length: 7 }, (_, i) => appleOn(addDays(date, -1 - i))).filter((v): v is number => !!v);
    if (recent.length) {
      restingKcal = recent.reduce((a, b) => a + b, 0) / recent.length;
      restingSource = 'apple-avg';
    }
  }
  const resting = Math.round(restingKcal);
  const healthActive = !h.connected ? undefined : partial ? (h.todayActive ?? undefined) : h.active?.[date];
  const source: DayBalance['source'] = healthActive !== undefined && healthActive > 0 ? 'health' : 'estimate';
  // Without Health data, use the activity level you picked (what the calorie target is built on).
  const active = Math.round(source === 'health' ? healthActive! : tdee(data.profile, kg) - formula);
  // Workouts the watch can't see count once you tick them off (the activity-level estimate already covers them).
  const done = new Set(data.tasksDone[date] ?? []);
  const extra = source === 'health' ? workoutsOn(data, date).filter((w) => !w.tracked) : [];
  const asItem = (w: (typeof extra)[number]) => ({ name: w.name, emoji: w.emoji, kcal: Math.round(workoutKcal(w, kg)) });
  const workouts = extra.filter((w) => done.has(`workout:${w.id}`)).map(asItem);
  const unticked = extra.filter((w) => !done.has(`workout:${w.id}`)).map(asItem);
  const burned = resting + active + workouts.reduce((s, w) => s + w.kcal, 0);
  return { date, eaten, logged: entries.length > 0, resting, restingSource, active, workouts, unticked, burned, deficit: burned - eaten, source, partial };
}

/** The last `n` days up to and including `end`, oldest first. */
export function recentBalances(data: AppData, n = 7, end = today()): DayBalance[] {
  return Array.from({ length: n }, (_, i) => dayBalance(data, addDays(end, i - n + 1)));
}
