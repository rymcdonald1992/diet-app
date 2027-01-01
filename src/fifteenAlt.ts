// "Hyrox / HIIT instead": a hard workout in Apple Health covers that day's 15 (no lock, full marks), at most
// twice a week (Monday to Sunday). The 15 session itself waits for the next day. Daily reps are unaffected.
import { addDays, weekStart } from './calc';
import { AppData } from './types';

export const ALT_PER_WEEK = 2;

export const altOn = (data: AppData, date: string) => data.fifteenAlt?.[date];

/** How many "instead" days are used in the Monday-Sunday week of `date`. */
export function altUsedInWeek(data: AppData, date: string): number {
  const mon = weekStart(date);
  let n = 0;
  for (let i = 0; i < 7; i++) if (data.fifteenAlt?.[addDays(mon, i)]) n++;
  return n;
}
