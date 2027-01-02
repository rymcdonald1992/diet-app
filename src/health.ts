import { Platform } from 'react-native';
import { addDays, today } from './calc';
import type { AppData } from './types';

// Apple Health (HealthKit). Reads Active Energy (calories burned by moving), Resting Energy
// (what Apple estimates your body burns at rest, from your Health profile and the Watch), Steps and Sleep. The only
// thing it writes is a finished bike ride (see saveRideToHealth at the end).
// The library is loaded lazily and only on iOS, so the web preview and Expo Go (which lack the
// native module) keep working without it.

const ACTIVE = 'HKQuantityTypeIdentifierActiveEnergyBurned' as const;
const RESTING = 'HKQuantityTypeIdentifierBasalEnergyBurned' as const;
const STEPS = 'HKQuantityTypeIdentifierStepCount' as const;
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis' as const;
const ASLEEP = new Set([1, 3, 4, 5]); // unspecified, core, deep, REM (not "in bed" or "awake")

type HK = typeof import('@kingstinct/react-native-healthkit');

async function load(): Promise<HK | null> {
  if (Platform.OS !== 'ios') return null;
  try {
    const hk = await import('@kingstinct/react-native-healthkit');
    return hk.isHealthDataAvailable() ? hk : null;
  } catch {
    return null; // native module missing (e.g. Expo Go)
  }
}

export async function healthAvailable(): Promise<boolean> {
  return (await load()) !== null;
}

/** Shows Apple's permission sheet. Resolves false if Health isn't available on this device. */
export async function connectHealth(): Promise<boolean> {
  const hk = await load();
  if (!hk) return false;
  await hk.requestAuthorization({ toRead: READ });
  asked = true;
  return true;
}

const READ = [ACTIVE, RESTING, STEPS, SLEEP];
let asked = false;
/** People who connected before Resting Energy was added get asked for it once (no sheet if already answered). */
async function askOnce(hk: HK) {
  if (asked) return;
  asked = true;
  await hk.requestAuthorization({ toRead: READ }).catch(() => {});
}

function dayStart(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

async function energyBetween(hk: HK, type: typeof ACTIVE | typeof RESTING, start: Date, end: Date): Promise<number> {
  const res = await hk.queryStatisticsForQuantity(type, ['cumulativeSum'], {
    filter: { date: { startDate: start, endDate: end } },
    unit: 'kcal',
  });
  return res.sumQuantity?.quantity ?? 0;
}

async function stepsBetween(hk: HK, start: Date, end: Date): Promise<number> {
  const res = await hk.queryStatisticsForQuantity(STEPS, ['cumulativeSum'], {
    filter: { date: { startDate: start, endDate: end } },
    unit: 'count',
  });
  return Math.round(res.sumQuantity?.quantity ?? 0);
}

const NAP_MAX_MIN = 120; // a stretch of sleep under 2 hours is a nap, not the night's sleep
const WAKE_GAP_MIN = 30; // waking up for less than this mid-night still counts as the same sleep

/** Sleep for the night starting on `night` (6 PM that evening to 2 PM next day): when you fell asleep and how long.
 *  Naps (stretches under 2 hours, e.g. dozing on the couch at 7 PM) are ignored. */
async function sleepFor(hk: HK, night: string): Promise<{ asleep: string; minutes: number } | null> {
  const start = new Date(dayStart(night).getTime() + 18 * 3600e3);
  const end = new Date(dayStart(night).getTime() + 38 * 3600e3);
  const samples = await hk.queryCategorySamples(SLEEP, { filter: { date: { startDate: start, endDate: end } }, limit: 0, ascending: true });
  const spans = samples
    .filter((s) => ASLEEP.has(Number(s.value)))
    .map((s) => ({ from: new Date(s.startDate).getTime(), to: new Date(s.endDate).getTime() }))
    .sort((a, b) => a.from - b.from);
  // Join samples into sleeps: overlapping (watch + phone) or separated by a short wake-up.
  const sleeps: { from: number; to: number; ms: number }[] = [];
  for (const sp of spans) {
    const cur = sleeps[sleeps.length - 1];
    if (cur && sp.from - cur.to <= WAKE_GAP_MIN * 60e3) {
      cur.ms += Math.max(0, sp.to - Math.max(sp.from, cur.to));
      cur.to = Math.max(cur.to, sp.to);
    } else sleeps.push({ from: sp.from, to: sp.to, ms: sp.to - sp.from });
  }
  const real = sleeps.filter((s) => s.ms / 60e3 >= NAP_MAX_MIN);
  if (!real.length) return null;
  const minutes = real.reduce((m, s) => m + s.ms / 60e3, 0);
  return { asleep: new Date(real[0].from).toISOString(), minutes: Math.round(minutes) };
}

export type HealthReading = {
  avgActive7: number | null;
  todayActive: number;
  /** Active kcal for each of the last 14 full days (days with none are left out). */
  active: Record<string, number>;
  /** Apple's Resting Energy for each of the last 14 full days (days with none, e.g. no Watch, are left out). */
  resting: Record<string, number>;
  steps: Record<string, number>;
  sleep: Record<string, { asleep: string; minutes: number }>;
  sleepChecked: string[]; // nights read from Health; any not in `sleep` had no real sleep (naps only, or none)
  morning?: { date: string; from: string; steps: number }; // today's steps since the wake-up window opened
};

/**
 * Today's active calories so far, plus the average over the last 7 full days.
 * Days with no data (phone left at home, no Watch) are skipped from the average.
 * Note: if permission was denied, HealthKit simply returns no data.
 */
let morningFrom: string | null = null;
/** "HH:MM" the wake-up alarm starts counting steps from (30 min before it rings), or null when it's off. */
export function setMorningFrom(hm: string | null) {
  morningFrom = hm;
}

export async function readActiveEnergy(): Promise<HealthReading | null> {
  const hk = await load();
  if (!hk) return null;
  await askOnce(hk);
  const t = today();
  const todayActive = await energyBetween(hk, ACTIVE, dayStart(t), new Date());
  const days: number[] = [];
  const active: Record<string, number> = {};
  const resting: Record<string, number> = {};
  if (todayActive > 0) active[t] = Math.round(todayActive);
  for (let i = 1; i <= 14; i++) {
    const d = addDays(t, -i);
    const kcal = await energyBetween(hk, ACTIVE, dayStart(d), dayStart(addDays(d, 1))).catch(() => 0);
    if (kcal > 0) active[d] = Math.round(kcal);
    const rest = await energyBetween(hk, RESTING, dayStart(d), dayStart(addDays(d, 1))).catch(() => 0);
    // A day the Watch was off for hours under-counts, so keep only fairly complete days.
    if (rest > 800) resting[d] = Math.round(rest);
    if (kcal > 0 && i <= 7) days.push(kcal);
  }
  // Steps for today and the last 14 days (burn, deficit and report card). Days with none are left out.
  const steps: Record<string, number> = {};
  for (let i = 0; i <= 14; i++) {
    const d = addDays(t, -i);
    const n = await stepsBetween(hk, dayStart(d), i === 0 ? new Date() : dayStart(addDays(d, 1))).catch(() => 0);
    if (n > 0) steps[d] = n;
  }
  // Steps since the wake-up window opened today (so steps after midnight don't stop the alarm early).
  let morning: HealthReading['morning'];
  if (morningFrom) {
    const [h, m] = morningFrom.split(':').map(Number);
    const from = new Date(dayStart(t).getTime() + (h * 60 + m) * 60_000);
    if (Date.now() > from.getTime()) morning = { date: t, from: morningFrom, steps: await stepsBetween(hk, from, new Date()).catch(() => 0) };
  }
  // Sleep for the last 7 nights (if the watch is worn to bed).
  const sleep: Record<string, { asleep: string; minutes: number }> = {};
  const sleepChecked: string[] = [];
  for (let i = 1; i <= 7; i++) {
    const night = addDays(t, -i);
    const s = await sleepFor(hk, night).then(
      (v) => (sleepChecked.push(night), v),
      () => null,
    );
    if (s) sleep[night] = s;
  }
  const avgActive7 = days.length >= 3 ? days.reduce((a, b) => a + b, 0) / days.length : null;
  return { avgActive7: avgActive7 === null ? null : Math.round(avgActive7), todayActive: Math.round(todayActive), active, resting, steps, sleep, sleepChecked, morning };
}

/** How often Apple Health (steps, energy, sleep) is re-read while the app is open on screen (it never runs in the background). */
export const HEALTH_REFRESH_MS = 5 * 60 * 1000;

/** Saves a fresh reading. Nights just re-read replace what was saved, so an old nap-as-bedtime entry gets dropped. */
export function applyHealthReading(d: AppData, r: HealthReading): AppData {
  const { sleepChecked, morning, ...reading } = r;
  const sleep = { ...d.health.sleep };
  for (const n of sleepChecked) delete sleep[n];
  return {
    ...d,
    ...(morning ? { wake: { ...d.wake, morning } } : {}),
    health: {
      ...d.health,
      ...reading,
      steps: { ...d.health.steps, ...r.steps },
      active: { ...(d.health.active ?? {}), ...r.active },
      resting: { ...(d.health.resting ?? {}), ...r.resting },
      sleep: { ...sleep, ...r.sleep },
      updatedAt: new Date().toISOString(),
    },
  };
}

// ---------- Workouts (proof for "Hyrox / HIIT instead of the 15") ----------
const WORKOUT = 'HKWorkoutTypeIdentifier' as const;
/** Workout types that count as a Hyrox / HIIT day (Apple's HKWorkoutActivityType numbers). */
export const HARD_TYPES: Record<number, string> = { 63: 'HIIT', 20: 'Functional strength', 11: 'Cross training', 73: 'Mixed cardio' };
export const HARD_MIN_MINUTES = 20;
export type HardWorkout = { type: string; minutes: number; kcal: number | null; start: string; source: string };

let askedWorkouts = false;
/** Today's (or a date's) Hyrox / HIIT-type workouts from Apple Health, longest first. null = Health not available. */
export async function hardWorkoutsOn(date: string): Promise<HardWorkout[] | null> {
  const hk = await load();
  if (!hk) return null;
  if (!askedWorkouts) {
    askedWorkouts = true;
    await hk.requestAuthorization({ toRead: [...READ, WORKOUT] }).catch(() => {});
  }
  const start = dayStart(date);
  const end = dayStart(addDays(date, 1));
  const list = await hk.queryWorkoutSamples({ filter: { date: { startDate: start, endDate: end } }, limit: 0 });
  return list
    .map((w) => {
      const secs = w.duration.unit === 'min' ? w.duration.quantity * 60 : w.duration.unit === 'hr' ? w.duration.quantity * 3600 : w.duration.quantity;
      const e = w.totalEnergyBurned;
      const kcal = e ? Math.round(e.unit === 'kJ' ? e.quantity / 4.184 : e.unit === 'cal' ? e.quantity / 1000 : e.quantity) : null;
      return {
        type: HARD_TYPES[w.workoutActivityType as number] ?? '',
        minutes: Math.round(secs / 60),
        kcal,
        start: new Date(w.startDate).toISOString(),
        source: w.sourceRevision?.source?.name ?? 'Apple Health',
      };
    })
    .filter((w) => w.type && w.minutes >= HARD_MIN_MINUTES)
    .sort((a, b) => b.minutes - a.minutes);
}

// ---------- Bike rides -> Apple Health ----------
// A finished ride is saved as one workout (Cycling, or HIIT with rip intervals) with its calories and distance, so it
// syncs to the iPhone through iCloud and counts in the day's active calories. Never twice: if Health already has a
// workout covering the same time (the Watch, or this ride saved before), nothing is saved.
const CYCLE_DIST = 'HKQuantityTypeIdentifierDistanceCycling' as const;
const CYCLING = 13;
const HIIT = 63;

export type RideHealth = { result: 'saved' | 'duplicate' | 'unavailable' | 'failed'; source?: string; error?: string };

/** The share of the shorter of two time ranges that they have in common (0-1). */
export function overlapShare(a0: number, a1: number, b0: number, b1: number): number {
  const shared = Math.min(a1, b1) - Math.max(a0, b0);
  const shorter = Math.min(a1 - a0, b1 - b0);
  return shorter > 0 && shared > 0 ? shared / shorter : 0;
}

export async function saveRideToHealth(r: { startedAt: number; endedAt: number; kcal: number | null; distanceM: number; hiit?: unknown }): Promise<RideHealth> {
  const hk = await load();
  if (!hk) return { result: 'unavailable' };
  try {
    await hk.requestAuthorization({ toShare: [WORKOUT, ACTIVE, CYCLE_DIST], toRead: [...READ, WORKOUT] });
    const start = new Date(r.startedAt);
    const end = new Date(r.endedAt);
    const around = await hk.queryWorkoutSamples({
      filter: { date: { startDate: new Date(r.startedAt - 3 * 3600_000), endDate: new Date(r.endedAt + 3600_000) } },
      limit: 0,
    });
    const dup = around.find((w) => overlapShare(r.startedAt, r.endedAt, new Date(w.startDate).getTime(), new Date(w.endDate).getTime()) >= 0.5);
    if (dup) return { result: 'duplicate', source: dup.sourceRevision?.source?.name ?? 'another app' };
    const quantities = [
      ...(r.kcal ? [{ startDate: start, endDate: end, quantityType: ACTIVE, quantity: r.kcal, unit: 'kcal' }] : []),
      ...(r.distanceM > 0 ? [{ startDate: start, endDate: end, quantityType: CYCLE_DIST, quantity: r.distanceM, unit: 'm' }] : []),
    ];
    await hk.saveWorkoutSample((r.hiit ? HIIT : CYCLING) as never, quantities, start, end, {
      ...(r.kcal ? { energyBurned: r.kcal } : {}),
      ...(r.distanceM > 0 ? { distance: r.distanceM } : {}),
    });
    return { result: 'saved' };
  } catch (e) {
    return { result: 'failed', error: e instanceof Error ? e.message : String(e) };
  }
}

/** Bike lock proof: a cycling or HIIT workout of 10+ minutes on `date` (from the iPad, the Watch, or any app). */
export async function bikeRideOn(date: string, minMinutes = 10): Promise<{ type: string; minutes: number; source: string } | null> {
  const hk = await load();
  if (!hk) return null;
  if (!askedWorkouts) {
    askedWorkouts = true;
    await hk.requestAuthorization({ toRead: [...READ, WORKOUT] }).catch(() => {});
  }
  const list = await hk.queryWorkoutSamples({ filter: { date: { startDate: dayStart(date), endDate: dayStart(addDays(date, 1)) } }, limit: 0 });
  for (const w of list) {
    const t = w.workoutActivityType as number;
    if (t !== CYCLING && t !== HIIT) continue;
    const secs = w.duration.unit === 'min' ? w.duration.quantity * 60 : w.duration.unit === 'hr' ? w.duration.quantity * 3600 : w.duration.quantity;
    if (secs >= minMinutes * 60)
      return { type: t === HIIT ? 'HIIT' : 'Cycling', minutes: Math.round(secs / 60), source: w.sourceRevision?.source?.name ?? 'Apple Health' };
  }
  return null;
}
