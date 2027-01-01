// Ontario holidays (statutory, plus the Civic Holiday most workplaces take), with the weekday off when one falls on
// a weekend. Used to skip the wake-up alarm.
import { addDays, weekdayOf } from './calc';

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** The nth weekday (0 = Sun) of a month; n = -1 for "the Monday on or before the 24th" style cases isn't needed. */
function nthWeekday(y: number, m: number, wd: number, n: number): string {
  let d = iso(y, m, 1);
  while (weekdayOf(d) !== wd) d = addDays(d, 1);
  return addDays(d, 7 * (n - 1));
}
/** Easter Sunday (Anonymous Gregorian algorithm). */
function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}

const cache = new Map<number, Map<string, string>>();
export function holidaysIn(y: number): Map<string, string> {
  const hit = cache.get(y);
  if (hit) return hit;
  const out = new Map<string, string>();
  const add = (d: string, name: string) => out.set(d, out.get(d) ?? name);
  // New Year's and Canada Day: Saturday → Monday, Sunday → Monday.
  for (const [d, name] of [[iso(y, 1, 1), 'New Year’s Day'], [iso(y, 7, 1), 'Canada Day']] as const) {
    add(d, name);
    const wd = weekdayOf(d);
    if (wd === 6) add(addDays(d, 2), `${name} (day off)`);
    if (wd === 0) add(addDays(d, 1), `${name} (day off)`);
  }
  // Christmas and Boxing Day: a weekend one moves two days later.
  for (const [d, name] of [[iso(y, 12, 25), 'Christmas'], [iso(y, 12, 26), 'Boxing Day']] as const) {
    add(d, name);
    const wd = weekdayOf(d);
    if (wd === 6 || wd === 0) add(addDays(d, 2), `${name} (day off)`);
  }
  add(nthWeekday(y, 2, 1, 3), 'Family Day');
  add(addDays(easter(y), -2), 'Good Friday');
  let vic = iso(y, 5, 24); // Victoria Day: the Monday on or before May 24
  while (weekdayOf(vic) !== 1) vic = addDays(vic, -1);
  add(vic, 'Victoria Day');
  add(nthWeekday(y, 8, 1, 1), 'Civic Holiday');
  add(nthWeekday(y, 9, 1, 1), 'Labour Day');
  add(nthWeekday(y, 10, 1, 2), 'Thanksgiving');
  cache.set(y, out);
  return out;
}

export const holidayOn = (date: string): string | undefined => holidaysIn(+date.slice(0, 4)).get(date);

/** The next holiday on or after a date. */
export function nextHoliday(from: string): { date: string; name: string } | undefined {
  for (let d = from, i = 0; i < 400; d = addDays(d, 1), i++) {
    const name = holidayOn(d);
    if (name) return { date: d, name };
  }
  return undefined;
}
