// Water goal: worked out from your weight, activity, sweat and the day's workouts.
import { currentWeightKg, ML_PER_OZ, weekdayOf } from './calc';
import { AppData, Units, Workout } from './types';

const ACTIVITY_ML = { sedentary: 0, light: 250, moderate: 500, active: 750 } as const;
const HEAVY_SWEAT = 0.15; // +15% every day
const SWEAT_ML_PER_HOUR = { normal: 700, heavy: 1000 }; // replacing sweat during a workout

export const glassMl = (units: Units) => (units === 'imperial' ? 8 * ML_PER_OZ : 250);

export function workoutsOn(data: AppData, date: string): Workout[] {
  const wd = weekdayOf(date);
  return data.workouts.filter((w) => w.weekday === wd).sort((a, b) => a.time.localeCompare(b.time));
}

/** Extra water for one workout, to replace what you sweat. */
export function workoutWaterMl(data: AppData, w: Workout): number {
  const rate = data.profile.heavySweat ? SWEAT_ML_PER_HOUR.heavy : SWEAT_ML_PER_HOUR.normal;
  return Math.round(((w.minutes / 60) * rate) / 50) * 50;
}

export type WaterGoal = { ml: number; parts: { label: string; ml: number }[]; auto: boolean };

export function waterGoal(data: AppData, date: string): WaterGoal {
  const p = data.profile;
  if (!p.waterAuto) return { ml: p.waterGoalMl, parts: [], auto: false };
  const parts: { label: string; ml: number }[] = [];
  const base = 33 * currentWeightKg(data);
  parts.push({ label: 'your weight', ml: base });
  const act = ACTIVITY_ML[p.activity] ?? 0;
  if (act) parts.push({ label: 'activity', ml: act });
  if (p.heavySweat) parts.push({ label: 'heavy sweating', ml: (base + act) * HEAVY_SWEAT });
  for (const w of workoutsOn(data, date)) parts.push({ label: w.name.toLowerCase(), ml: workoutWaterMl(data, w) });
  const rounded = parts.map((x) => ({ ...x, ml: Math.round(x.ml / 50) * 50 }));
  const ml = Math.min(6000, rounded.reduce((s, x) => s + x.ml, 0));
  return { ml, parts: rounded, auto: true };
}

export const waterDrunk = (data: AppData, date: string) => data.water[date] ?? 0;

export function addWater(d: AppData, date: string, ml: number): AppData {
  return { ...d, water: { ...d.water, [date]: Math.max(0, (d.water[date] ?? 0) + ml) } };
}
