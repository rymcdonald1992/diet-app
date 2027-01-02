// The rip-interval workout in progress. Kept outside the screen (like the Bluetooth session) so it keeps running
// when you switch tabs. Records watts and cadence during each rip for the results.
import { useSyncExternalStore } from 'react';
import { buildSteps, HiitConfig, Position, positionAt, RipStat, Step } from './intervals';
import { getBike } from './session';

type Acc = { w: number; wn: number; peak: number; c: number; cn: number };

export type WorkoutState = {
  steps: Step[];
  config: HiitConfig | null;
  startedAt: number | null; // null when not started
  pausedAt: number | null;
  pausedMs: number;
  pos: Position | null;
  rips: Record<number, Acc>; // by round
  finished: boolean;
};

const idle: WorkoutState = { steps: [], config: null, startedAt: null, pausedAt: null, pausedMs: 0, pos: null, rips: {}, finished: false };
let state: WorkoutState = idle;
const listeners = new Set<() => void>();
function set(p: Partial<WorkoutState>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}
export const getWorkout = () => state;
export function useWorkout(): WorkoutState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

let timer: ReturnType<typeof setInterval> | null = null;
const elapsed = (now: number) => (state.startedAt === null ? 0 : (now - state.startedAt - state.pausedMs - (state.pausedAt ? now - state.pausedAt : 0)) / 1000);

function tick() {
  if (state.startedAt === null || state.pausedAt) return;
  const pos = positionAt(state.steps, elapsed(Date.now()));
  let rips = state.rips;
  const b = getBike();
  if (pos.step?.kind === 'rip' && pos.step.round && b.phase === 'connected' && !b.stale) {
    const r = pos.step.round;
    const a = rips[r] ?? { w: 0, wn: 0, peak: 0, c: 0, cn: 0 };
    const w = b.metrics.powerW;
    const c = b.metrics.cadenceRpm;
    rips = {
      ...rips,
      [r]: {
        w: a.w + (w ?? 0),
        wn: a.wn + (w === undefined ? 0 : 1),
        peak: Math.max(a.peak, w ?? 0),
        c: a.c + (c ?? 0),
        cn: a.cn + (c === undefined ? 0 : 1),
      },
    };
  }
  if (pos.done) {
    stopTimer();
    set({ pos, rips, finished: true });
  } else set({ pos, rips });
}

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

export function startWorkout(config: HiitConfig) {
  stopTimer();
  const steps = buildSteps(config);
  state = { ...idle, steps, config, startedAt: Date.now(), pos: positionAt(steps, 0) };
  listeners.forEach((l) => l());
  timer = setInterval(tick, 250);
}

export function pauseWorkout() {
  if (state.startedAt === null || state.finished) return;
  if (state.pausedAt) {
    set({ pausedMs: state.pausedMs + (Date.now() - state.pausedAt), pausedAt: null });
  } else set({ pausedAt: Date.now() });
}

/** End early: what's done so far counts as the result. */
export function stopWorkout() {
  stopTimer();
  if (state.startedAt === null) return;
  set({ finished: true, pausedAt: null });
}

export function clearWorkout() {
  stopTimer();
  state = idle;
  listeners.forEach((l) => l());
}

export const running = (w: WorkoutState) => w.startedAt !== null && !w.finished;

/** Watts and cadence for each rip done. */
export function ripStats(w: WorkoutState): RipStat[] {
  return Object.entries(w.rips)
    .map(([r, a]) => ({
      round: Number(r),
      avgW: a.wn ? Math.round(a.w / a.wn) : null,
      peakW: a.wn ? Math.round(a.peak) : null,
      avgRpm: a.cn ? Math.round(a.c / a.cn) : null,
    }))
    .sort((a, b) => a.round - b.round);
}
