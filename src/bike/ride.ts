// Ride maths, kept pure so it's easy to test. The session feeds it every bike packet and a 1-second tick.
import type { Ride } from '../types';
import type { BikeMetricKey } from './ftms';

type Metrics = Partial<Record<BikeMetricKey, number>>;

export type RideRec = {
  startedAt: number;
  lastAt: number | null; // time of the last packet counted
  movingS: number;
  distanceM: number;
  energyJ: number;
  hadPower: boolean;
  maxPowerW: number;
  powerSum: number; // over moving seconds
  cadSum: number;
  speedSum: number;
  movingSamples: number;
  trace: { p: number[]; c: number[]; s: number[]; r: number[] };
};

/** Gaps longer than this (a dropped connection, a stall) aren't counted as riding. */
export const MAX_GAP_S = 5;
/** Human efficiency on a bike: about 24% of the food energy burned turns into watts at the pedals. */
export const EFFICIENCY = 0.24;
/** Keep the per-second trace for the newest rides only (about 35 KB an hour each). */
export const TRACE_KEEP = 20;

export const newRide = (now: number): RideRec => ({
  startedAt: now,
  lastAt: null,
  movingS: 0,
  distanceM: 0,
  energyJ: 0,
  hadPower: false,
  maxPowerW: 0,
  powerSum: 0,
  cadSum: 0,
  speedSum: 0,
  movingSamples: 0,
  trace: { p: [], c: [], s: [], r: [] },
});

export const isMoving = (m: Metrics) => (m.cadenceRpm ?? 0) > 0 || (m.powerW ?? 0) > 0 || (m.speedKmh ?? 0) > 0;

/** Count the time since the last packet using the latest values (speed for distance, watts for energy). */
export function onPacket(r: RideRec, m: Metrics, now: number): RideRec {
  const dt = r.lastAt === null ? 0 : (now - r.lastAt) / 1000;
  const next = { ...r, lastAt: now };
  if (dt <= 0 || dt > MAX_GAP_S || !isMoving(m)) return next;
  const p = Math.max(0, m.powerW ?? 0);
  next.movingS = r.movingS + dt;
  next.distanceM = r.distanceM + (Math.max(0, m.speedKmh ?? 0) / 3.6) * dt;
  next.energyJ = r.energyJ + p * dt;
  if (m.powerW !== undefined) next.hadPower = true;
  next.maxPowerW = Math.max(r.maxPowerW, p);
  return next;
}

/** Once a second while connected: add a trace sample and the moving averages. */
export function onSecond(r: RideRec, m: Metrics, stale: boolean): RideRec {
  const moving = !stale && isMoving(m);
  const p = moving ? Math.max(0, Math.round(m.powerW ?? 0)) : 0;
  const c = moving ? Math.round(m.cadenceRpm ?? 0) : 0;
  const s = moving ? Math.round((m.speedKmh ?? 0) * 10) : 0;
  const res = Math.round(m.resistance ?? 0);
  const trace = { p: [...r.trace.p, p], c: [...r.trace.c, c], s: [...r.trace.s, s], r: [...r.trace.r, res] };
  if (!moving) return { ...r, trace };
  return {
    ...r,
    trace,
    powerSum: r.powerSum + p,
    cadSum: r.cadSum + (m.cadenceRpm ?? 0),
    speedSum: r.speedSum + (m.speedKmh ?? 0),
    movingSamples: r.movingSamples + 1,
  };
}

/** Calories burned from the work done at the pedals (kJ at ~24% efficiency, so about 1 kcal per kJ). */
export const kcalFrom = (energyJ: number) => energyJ / 4184 / EFFICIENCY;

export function summary(r: RideRec, id: string, date: string, now: number, device?: string): Ride {
  const n = r.movingSamples;
  const avg = (sum: number) => (n ? sum / n : null);
  return {
    id,
    date,
    startedAt: r.startedAt,
    endedAt: now,
    movingS: Math.round(r.movingS),
    distanceM: Math.round(r.distanceM),
    kcal: r.hadPower ? Math.round(kcalFrom(r.energyJ)) : null,
    avgPowerW: r.hadPower && n ? Math.round(r.powerSum / n) : null,
    maxPowerW: r.hadPower ? Math.round(r.maxPowerW) : null,
    avgCadenceRpm: avg(r.cadSum) === null ? null : Math.round(avg(r.cadSum)!),
    avgSpeedKmh: avg(r.speedSum) === null ? null : Math.round(avg(r.speedSum)! * 10) / 10,
    device,
    trace: r.trace,
  };
}

/** Add a ride, keeping the trace only on the newest TRACE_KEEP rides. */
export function addRide(rides: Ride[], ride: Ride): Ride[] {
  const all = [...rides, ride];
  return all.map((x, i) => (i < all.length - TRACE_KEEP && x.trace ? { ...x, trace: undefined } : x));
}

export const fmtDuration = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

export const fmtKm = (m: number) => (m / 1000).toFixed(m < 10000 ? 2 : 1);
