// Daily calorie deficit: what you burned (formula resting burn + step-based active calories) minus what you logged.
import { dayBurn, sumMacros, tdee, today } from './calc';
import { AppData } from './types';

export type DayBalance = {
  date: string;
  eaten: number;
  /** Calories logged that day (false: nothing logged, so the deficit means little). */
  logged: boolean;
  /** Resting burn from the formula (Mifflin-St Jeor) with that day's weigh-in, your height and age. Today: only up to now. */
  resting: number;
  /** That day's weight used for both parts (its weigh-in, or the last one before it). */
  kg: number;
  steps: number | null;
  /** Active calories: steps × kg × 0.0004 (flat ground, so a floor; no steps = 0), or the activity-level estimate without Apple Health. */
  active: number;
  burned: number;
  /** burned − eaten: positive is a deficit, negative a surplus. */
  deficit: number;
  /** 'steps' with Apple Health connected, else the activity-level estimate. */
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

export function dayBalance(data: AppData, date: string, now = new Date()): DayBalance {
  const partial = date === today();
  const entries = data.entries.filter((e) => e.date === date);
  const eaten = Math.round(sumMacros(entries).calories);
  // Apple's Resting and Active Energy aren't used: resting comes from the formula, active from steps.
  // Workouts add nothing, so burn stays a conservative floor.
  const day = dayBurn(data, date);
  // Today, resting burn builds up through the day (at 1 AM, about an hour's worth) and step calories add on as you walk.
  // The app re-reads Health every 5 minutes while open, so Burned climbs as the day goes.
  // With Apple Health connected, no steps means 0 steps (never a guess, so burn stays a floor).
  // Only without Health is the activity level you picked used, building up through the day the same way.
  const frac = partial ? (now.getHours() * 60 + now.getMinutes()) / 1440 : 1;
  const source: DayBalance['source'] = data.health.connected ? 'steps' : 'estimate';
  const active = Math.round(source === 'steps' ? (day.active ?? 0) : (tdee(data.profile, day.kg) - day.bmr) * frac);
  const resting = Math.round(day.bmr * frac);
  const burned = resting + active;
  return { date, eaten, logged: entries.length > 0, resting, kg: day.kg, steps: day.steps, active, burned, deficit: burned - eaten, source, partial };
}
