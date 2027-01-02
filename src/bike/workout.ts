// The workout in progress: Rip intervals, 4x4, or a 300-calorie ride. Kept outside the screen (like the Bluetooth
// session) so it keeps running when you switch tabs. Records watts, cadence and time on target for each interval.
import { useSyncExternalStore } from 'react';
import { Position, positionAt, RipStat, Step, stepsFor, WorkoutConfig, zone } from './intervals';
import { kcalFrom } from './ride';
import { getBike } from './session';

export const KCAL_GOAL = 300;

type Acc = { w: number; wn: number; peak: number; c: number; cn: number; on: number; zn: number };
export type GoalConfig = { kind: 'kcal'; goal: number };
export type AnyConfig = WorkoutConfig | GoalConfig;

export type WorkoutState = {
  config: AnyConfig | null;
  steps: Step[]; // empty for the calorie ride
  startedAt: number | null; // null when not started
  pausedAt: number | null;
  pausedMs: number;
  pos: Position | null;
  rips: Record<number, Acc>; // by round: the rips (Rip) or hard intervals (4x4)
  kcalStartJ: number | null; // calorie ride: the ride's energy when it started (so only what's burned after counts)
  kcal: number; // calorie ride: burned since the start
  finished: boolean;
};

const idle: WorkoutState = { config: null, steps: [], startedAt: null, pausedAt: null, pausedMs: 0, pos: null, rips: {}, kcalStartJ: null, kcal: 0, finished: false };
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
export const elapsedS = (w: WorkoutState, now = Date.now()) =>
  w.startedAt === null ? 0 : (now - w.startedAt - w.pausedMs - (w.pausedAt ? now - w.pausedAt : 0)) / 1000;

function tick() {
  if (state.startedAt === null || state.pausedAt) return;
  const b = getBike();
  const c = state.config;
  if (c?.kind === 'kcal') {
    const ride = b.ride;
    if (!ride) return set({ pos: null }); // nothing burned until the ride starts
    const startJ = state.kcalStartJ ?? ride.energyJ;
    const kcal = Math.max(0, kcalFrom(ride.energyJ - startJ));
    if (kcal >= c.goal) {
      stopTimer();
      return set({ kcalStartJ: startJ, kcal, finished: true });
    }
    return set({ kcalStartJ: startJ, kcal });
  }
  const pos = positionAt(state.steps, elapsedS(state));
  let rips = state.rips;
  const st = pos.step;
  if ((st?.kind === 'rip' || st?.kind === 'hard') && st.round && b.phase === 'connected' && !b.stale) {
    const a = rips[st.round] ?? { w: 0, wn: 0, peak: 0, c: 0, cn: 0, on: 0, zn: 0 };
    const w = b.metrics.powerW;
    const rpm = b.metrics.cadenceRpm;
    const z = zone(w, st.target?.w);
    rips = {
      ...rips,
      [st.round]: {
        w: a.w + (w ?? 0),
        wn: a.wn + (w === undefined ? 0 : 1),
        peak: Math.max(a.peak, w ?? 0),
        c: a.c + (rpm ?? 0),
        cn: a.cn + (rpm === undefined ? 0 : 1),
        on: a.on + (z === 0 ? 1 : 0),
        zn: a.zn + (z === null ? 0 : 1),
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

export function startWorkout(config: AnyConfig) {
  stopTimer();
  const steps = config.kind === 'kcal' ? [] : stepsFor(config);
  state = { ...idle, config, steps, startedAt: Date.now(), pos: steps.length ? positionAt(steps, 0) : null, kcalStartJ: getBike().ride?.energyJ ?? null };
  listeners.forEach((l) => l());
  timer = setInterval(tick, 250);
}

export function pauseWorkout() {
  if (state.startedAt === null || state.finished) return;
  if (state.pausedAt) set({ pausedMs: state.pausedMs + (Date.now() - state.pausedAt), pausedAt: null });
  else set({ pausedAt: Date.now() });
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

/** Watts, cadence and time on target for each rip / hard interval done. */
export function ripStats(w: WorkoutState): RipStat[] {
  return Object.entries(w.rips)
    .map(([r, a]) => ({
      round: Number(r),
      avgW: a.wn ? Math.round(a.w / a.wn) : null,
      peakW: a.wn ? Math.round(a.peak) : null,
      avgRpm: a.cn ? Math.round(a.c / a.cn) : null,
      onTarget: a.zn ? Math.round((a.on / a.zn) * 100) : null,
    }))
    .sort((a, b) => a.round - b.round);
}
