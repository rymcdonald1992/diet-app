// Daily calorie deficit: what you burned (formula resting burn + step-based active calories) minus what you logged.
import { addDays, dayBurn, sumMacros, tdee, today } from './calc';
import { AppData } from './types';

export type DayBalance = {
  date: string;
  eaten: number;
  /** Calories logged that day (false: nothing logged, so the deficit means little). */
  logged: boolean;
  /** Resting burn from the formula (Mifflin-St Jeor) with that day's weigh-in, your height and age. */
  resting: number;
  /** That day's weight used for both parts (its weigh-in, or the last one before it). */
  kg: number;
  steps: number | null;
  /** Active calories: steps × kg × 0.0004 (flat ground, so a floor), or the activity-level estimate with no steps. */
  active: number;
  burned: number;
  /** burned − eaten: positive is a deficit, negative a surplus. */
  deficit: number;
  /** 'steps' when Apple Health had that day's steps, else the activity-level estimate. */
  source: 'steps' | 'estimate';
  /** Today: the day isn't over, so steps (and burn) keep going up. */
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
  const partial = date === today();
  const entries = data.entries.filter((e) => e.date === date);
  const eaten = Math.round(sumMacros(entries).calories);
  // Apple's Resting and Active Energy aren't used: resting comes from the formula, active from steps.
  // Workouts add nothing, so burn stays a conservative floor.
  const day = dayBurn(data, date);
  const source: DayBalance['source'] = data.health.connected && day.active !== null ? 'steps' : 'estimate';
  // Without steps, use the activity level you picked (what the calorie target falls back to).
  const active = Math.round(source === 'steps' ? day.active! : tdee(data.profile, day.kg) - day.bmr);
  const resting = Math.round(day.bmr);
  const burned = resting + active;
  return { date, eaten, logged: entries.length > 0, resting, kg: day.kg, steps: day.steps, active, burned, deficit: burned - eaten, source, partial };
}

/** The last `n` days up to and including `end`, oldest first. */
export function recentBalances(data: AppData, n = 7, end = today()): DayBalance[] {
  return Array.from({ length: n }, (_, i) => dayBalance(data, addDays(end, i - n + 1)));
}
