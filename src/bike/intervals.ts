// Interval workouts on the bike. Pure timing and target maths (tested); the running workout lives in workout.ts.
// - Rip: warm-up, then rounds of a 5 s ramp-up, 20 s all-out rip and a break, then a cool-down.
// - 4x4 (VO2 max): warm-up, then 4 rounds of 4 minutes hard and 3 minutes easy, then a cool-down.
import type { Ride } from '../types';

export type StepKind = 'warm' | 'ramp' | 'rip' | 'rest' | 'hard' | 'easy' | 'cool';
export type Range = [number, number];
export type Target = { rpm?: Range; w?: Range };
export type Step = { kind: StepKind; sec: number; round?: number; target?: Target };
export type HiitConfig = { rounds: number; restS: number; warmup: boolean };
export type FourConfig = { hardW: number; warmup: boolean };
export type WorkoutConfig = ({ kind: 'rip' } & HiitConfig) | ({ kind: '4x4' } & FourConfig);

export const RAMP_S = 5;
export const RIP_S = 20;
export const WARM_S = 120;
export const COOL_S = 120;
export const DEFAULT_HIIT: HiitConfig = { rounds: 8, restS: 35, warmup: true };
export const REST_OPTIONS = [10, 20, 35, 55];

export const FOUR_HARD_S = 240;
export const FOUR_EASY_S = 180;
export const FOUR_WARM_S = 300;
export const FOUR_COOL_S = 300;
export const FOUR_ROUNDS = 4;
export const DEFAULT_HARD_W = 150;

export const STEP_LABEL: Record<StepKind, string> = {
  warm: 'WARM UP',
  ramp: 'RAMP UP',
  rip: 'RIP!',
  rest: 'BREAK',
  hard: 'PUSH',
  easy: 'RECOVER',
  cool: 'COOL DOWN',
};
export const STEP_HINT: Record<StepKind, string> = {
  warm: 'Easy spin. Get the legs going.',
  ramp: 'Build the speed. Crank the resistance up now.',
  rip: 'Everything you’ve got!',
  rest: 'Easy spin. Resistance down, breathe.',
  hard: 'Hard but steady: you should just about hold it for all 4 minutes.',
  easy: 'Resistance down, spin easy, get your breath back.',
  cool: 'Easy spin to finish.',
};

/** The steps in order. No break after the last rip: it goes straight to the cool-down (or the end). */
export function buildSteps(c: HiitConfig): Step[] {
  const out: Step[] = [];
  if (c.warmup) out.push({ kind: 'warm', sec: WARM_S, target: { rpm: [85, 95] } });
  for (let r = 1; r <= c.rounds; r++) {
    out.push({ kind: 'ramp', sec: RAMP_S, round: r, target: { rpm: [100, 120] } }, { kind: 'rip', sec: RIP_S, round: r, target: { rpm: [110, 130] } });
    if (r < c.rounds) out.push({ kind: 'rest', sec: c.restS, round: r, target: { rpm: [70, 85] } });
  }
  if (c.warmup) out.push({ kind: 'cool', sec: COOL_S, target: { rpm: [75, 90] } });
  return out;
}

const r5 = (n: number) => Math.round(n / 5) * 5;

/** 4x4: hard at about your hard watts (±5%, 90-100 rpm), easy at about half (80-90 rpm). */
export function build4x4(c: FourConfig): Step[] {
  const h = c.hardW;
  const out: Step[] = [];
  if (c.warmup) out.push({ kind: 'warm', sec: FOUR_WARM_S, target: { rpm: [85, 95], w: [r5(h * 0.4), r5(h * 0.6)] } });
  for (let r = 1; r <= FOUR_ROUNDS; r++) {
    out.push({ kind: 'hard', sec: FOUR_HARD_S, round: r, target: { rpm: [90, 100], w: [r5(h * 0.95), r5(h * 1.05)] } });
    if (r < FOUR_ROUNDS) out.push({ kind: 'easy', sec: FOUR_EASY_S, round: r, target: { rpm: [80, 90], w: [r5(h * 0.4), r5(h * 0.55)] } });
  }
  if (c.warmup) out.push({ kind: 'cool', sec: FOUR_COOL_S, target: { rpm: [75, 90], w: [r5(h * 0.3), r5(h * 0.5)] } });
  return out;
}

export const stepsFor = (c: WorkoutConfig) => (c.kind === 'rip' ? buildSteps(c) : build4x4(c));

export const totalSec = (steps: Step[]) => steps.reduce((n, s) => n + s.sec, 0);

export type Position = { index: number; step: Step | null; left: number; next: Step | null; done: boolean };

/** Where the workout is `elapsed` seconds in. */
export function positionAt(steps: Step[], elapsed: number): Position {
  let t = 0;
  for (let i = 0; i < steps.length; i++) {
    t += steps[i].sec;
    if (elapsed < t) return { index: i, step: steps[i], left: t - elapsed, next: steps[i + 1] ?? null, done: false };
  }
  return { index: steps.length, step: null, left: 0, next: null, done: true };
}

/** -1 below the range, 0 in it, 1 above. null without a range or a value. */
export function zone(v: number | undefined, range: Range | undefined): -1 | 0 | 1 | null {
  if (v === undefined || !range) return null;
  return v < range[0] ? -1 : v > range[1] ? 1 : 0;
}

/** Best average over any `secs`-long stretch of a per-second series. */
export function bestAverage(series: number[], secs: number): number | null {
  if (series.length < secs) return null;
  let sum = 0;
  for (let i = 0; i < secs; i++) sum += series[i];
  let best = sum;
  for (let i = secs; i < series.length; i++) {
    sum += series[i] - series[i - secs];
    if (sum > best) best = sum;
  }
  return best / secs;
}

/** Suggested 4x4 hard watts: 90% of your best 4-minute power in saved rides (rounded to 5 W). null without one. */
export function suggestHardW(rides: Ride[]): number | null {
  let best = 0;
  for (const r of rides) {
    const b = r.trace ? bestAverage(r.trace.p, FOUR_HARD_S) : null;
    if (b && b > best) best = b;
  }
  return best > 0 ? r5(best * 0.9) : null;
}

export { BIKE_PLAN, PLAN_NOTE } from '../bikePlan';
export type { WorkoutKind } from '../bikePlan';

export type RipStat = { round: number; avgW: number | null; peakW: number | null; avgRpm: number | null; onTarget?: number | null };
