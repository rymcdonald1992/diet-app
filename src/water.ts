// Water: one daily goal (default 1 gallon), split evenly across the day's water reminders.
import { ML_PER_OZ, weekdayOf } from './calc';
import { AppData, Units, Workout } from './types';

export const glassMl = (units: Units) => (units === 'imperial' ? 8 * ML_PER_OZ : 250);

export const waterGoalMl = (data: AppData) => data.profile.waterGoalMl;

/** How much each water reminder asks for: the goal split across the reminders (5 → about 26 oz each for a gallon). */
export const waterServingMl = (data: AppData) => waterGoalMl(data) / Math.max(1, data.reminders.waterTimes.length);

export const waterDrunk = (data: AppData, date: string) => data.water[date] ?? 0;

export function addWater(d: AppData, date: string, ml: number): AppData {
  return { ...d, water: { ...d.water, [date]: Math.max(0, (d.water[date] ?? 0) + ml) } };
}

export function workoutsOn(data: AppData, date: string): Workout[] {
  const wd = weekdayOf(date);
  return data.workouts.filter((w) => w.weekday === wd).sort((a, b) => a.time.localeCompare(b.time));
}
