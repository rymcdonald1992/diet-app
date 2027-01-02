// Rip intervals: warm-up, then rounds of a 5 s ramp-up, 20 s all-out rip and a break, then a cool-down.
// Pure timing maths (tested); the running workout lives in workout.ts.

export type StepKind = 'warm' | 'ramp' | 'rip' | 'rest' | 'cool';
export type Step = { kind: StepKind; sec: number; round?: number };
export type HiitConfig = { rounds: number; restS: number; warmup: boolean };

export const RAMP_S = 5;
export const RIP_S = 20;
export const WARM_S = 120;
export const COOL_S = 120;
export const DEFAULT_HIIT: HiitConfig = { rounds: 8, restS: 35, warmup: true };
export const REST_OPTIONS = [10, 20, 35, 55];

export const STEP_LABEL: Record<StepKind, string> = { warm: 'WARM UP', ramp: 'RAMP UP', rip: 'RIP!', rest: 'BREAK', cool: 'COOL DOWN' };
export const STEP_HINT: Record<StepKind, string> = {
  warm: 'Easy spin. Get the legs going.',
  ramp: 'Build the speed. Crank the resistance up now.',
  rip: 'Everything you’ve got!',
  rest: 'Easy spin. Resistance down, breathe.',
  cool: 'Easy spin to finish.',
};

/** The steps in order. No break after the last rip: it goes straight to the cool-down (or the end). */
export function buildSteps(c: HiitConfig): Step[] {
  const out: Step[] = [];
  if (c.warmup) out.push({ kind: 'warm', sec: WARM_S });
  for (let r = 1; r <= c.rounds; r++) {
    out.push({ kind: 'ramp', sec: RAMP_S, round: r }, { kind: 'rip', sec: RIP_S, round: r });
    if (r < c.rounds) out.push({ kind: 'rest', sec: c.restS, round: r });
  }
  if (c.warmup) out.push({ kind: 'cool', sec: COOL_S });
  return out;
}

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

export type RipStat = { round: number; avgW: number | null; peakW: number | null; avgRpm: number | null };
