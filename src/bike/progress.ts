// Progress across saved rides, per workout: Rip best peak watts, 4x4 average hard watts, fastest 300 calories.
import type { Ride } from '../types';

export type Point = { date: string; value: number; id: string };
export type Series = { points: Point[]; best: Point | null; higherIsBetter: boolean };

const bestOf = (pts: Point[], higher: boolean) =>
  pts.reduce<Point | null>((b, p) => (!b || (higher ? p.value > b.value : p.value < b.value) ? p : b), null);

/** Rip: the best peak watts of each session. */
export function ripSeries(rides: Ride[]): Series {
  const points = rides
    .filter((r) => r.hiit?.kind === 'rip' || (r.hiit && !r.hiit.kind && r.hiit.rips.length))
    .map((r) => ({ date: r.date, id: r.id, value: Math.max(0, ...r.hiit!.rips.map((x) => x.peakW ?? 0)) }))
    .filter((p) => p.value > 0);
  return { points, best: bestOf(points, true), higherIsBetter: true };
}

/** Rip: the average watts across the rips of each session (how hard you held every rip, not just the best one). */
export function ripAvgSeries(rides: Ride[]): Series {
  const points = rides
    .filter((r) => r.hiit?.kind === 'rip' || (r.hiit && !r.hiit.kind && r.hiit.rips.length))
    .map((r) => {
      const ws = r.hiit!.rips.map((x) => x.avgW).filter((x): x is number => x !== null);
      return { date: r.date, id: r.id, value: ws.length ? Math.round(ws.reduce((a, b) => a + b, 0) / ws.length) : 0 };
    })
    .filter((p) => p.value > 0);
  return { points, best: bestOf(points, true), higherIsBetter: true };
}

/** 4x4: the average watts across the hard rounds of each session. */
export function fourSeries(rides: Ride[]): Series {
  const points = rides
    .filter((r) => r.hiit?.kind === '4x4')
    .map((r) => {
      const ws = r.hiit!.rips.map((x) => x.avgW).filter((x): x is number => x !== null);
      return { date: r.date, id: r.id, value: ws.length ? Math.round(ws.reduce((a, b) => a + b, 0) / ws.length) : 0 };
    })
    .filter((p) => p.value > 0);
  return { points, best: bestOf(points, true), higherIsBetter: true };
}

/** 300-calorie ride: seconds it took, for rides that reached the goal. Lower is better. */
export function kcalSeries(rides: Ride[], goal = 300): Series {
  const points = rides
    .filter((r) => r.hiit?.kind === 'kcal' && (r.hiit.kcal ?? 0) >= goal && (r.hiit.secs ?? 0) > 0)
    .map((r) => ({ date: r.date, id: r.id, value: r.hiit!.secs! }));
  return { points, best: bestOf(points, false), higherIsBetter: false };
}

/** Whether `value` beats every earlier session (the first one isn't a record: there's nothing to beat). */
export function isRecord(s: Series, value: number | null): boolean {
  if (value === null || !s.best) return false;
  return s.higherIsBetter ? value > s.best.value : value < s.best.value;
}
