// Weight trend: a smoothed line through your weigh-ins, so day-to-day water swings (salt, carbs, a big dinner)
// don't look like real gains or losses. Each weigh-in moves the trend 10% of the way per day since the last one
// (an exponentially weighted average that handles skipped days), and the weekly rate comes from the trend's slope.
import { addDays } from './calc';

export type TrendPoint = { date: string; kg: number; trend: number };

const dayNum = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};

/** Weigh-ins (sorted by date) with the trend value at each. */
export function weightTrend(points: { date: string; kg: number }[]): TrendPoint[] {
  const out: TrendPoint[] = [];
  for (const p of points) {
    const prev = out[out.length - 1];
    if (!prev) {
      out.push({ ...p, trend: p.kg });
      continue;
    }
    const days = Math.max(1, dayNum(p.date) - dayNum(prev.date));
    const k = 1 - Math.pow(0.9, days);
    out.push({ ...p, trend: prev.trend + k * (p.kg - prev.trend) });
  }
  return out;
}

export type TrendSummary = {
  trendKg: number;
  weeklyKg: number | null; // change per week (negative = losing); null until there's enough data
  goalDate: string | null; // when the trend reaches your goal at this rate
};

/** Current trend, weekly rate over the last 4 weeks (needs 4+ weigh-ins over 10+ days), and projected goal date. */
export function trendSummary(points: { date: string; kg: number }[], goalKg: number, todayIso: string): TrendSummary | null {
  const t = weightTrend(points);
  if (!t.length) return null;
  const last = t[t.length - 1];
  const recent = t.filter((p) => dayNum(p.date) >= dayNum(last.date) - 28);
  let weeklyKg: number | null = null;
  if (recent.length >= 4 && dayNum(last.date) - dayNum(recent[0].date) >= 10) {
    // Least-squares slope of trend vs day.
    const xs = recent.map((p) => dayNum(p.date));
    const ys = recent.map((p) => p.trend);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const num = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
    const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    if (den > 0) weeklyKg = (num / den) * 7;
  }
  let goalDate: string | null = null;
  if (weeklyKg !== null && weeklyKg < -0.02 && last.trend > goalKg) {
    const days = Math.ceil((last.trend - goalKg) / (-weeklyKg / 7));
    if (days < 3 * 365) goalDate = addDays(todayIso, days);
  }
  return { trendKg: last.trend, weeklyKg, goalDate };
}

export { dayNum };
