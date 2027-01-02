// The weekly bike plan and whether a planned ride is done. Kept outside src/bike so the lock code can use it
// without loading the Bike tab. Tuesday the hardest (4x4), Friday medium (Rip), Sunday 300 calories.
import { weekdayOf } from './calc';
import type { AppData } from './types';

export type WorkoutKind = 'rip' | '4x4' | 'kcal';
export const BIKE_PLAN: Partial<Record<number, WorkoutKind>> = { 2: '4x4', 5: 'rip', 0: 'kcal' };
export const PLAN_NOTE: Record<WorkoutKind, string> = { '4x4': 'hardest', rip: 'medium', kcal: '300 calories' };
export const BIKE_MIN_MINUTES = 10;

export const bikePlannedOn = (date: string) => BIKE_PLAN[weekdayOf(date)];

/**
 * A ride counts for the day: a cycling or HIIT workout of 10+ minutes in Apple Health (the iPad saves rides there, or
 * the Watch records one; the phone reads it into bikeDone), or a ride of 10+ minutes saved in the app on this device.
 */
export function bikeDoneOn(data: AppData, date: string): boolean {
  if (data.bikeDone?.[date]) return true;
  return (data.rides ?? []).some((r) => r.date === date && r.movingS >= BIKE_MIN_MINUTES * 60);
}
