import { Platform } from 'react-native';
import { addDays, today } from './calc';

// Apple Health (HealthKit) — read-only. Reads Active Energy (calories burned by moving), Steps and Sleep.
// The library is loaded lazily and only on iOS, so the web preview and Expo Go (which lack the
// native module) keep working without it.

const ACTIVE = 'HKQuantityTypeIdentifierActiveEnergyBurned' as const;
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
  await hk.requestAuthorization({ toRead: [ACTIVE, STEPS, SLEEP] });
  return true;
}

function dayStart(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

async function activeBetween(hk: HK, start: Date, end: Date): Promise<number> {
  const res = await hk.queryStatisticsForQuantity(ACTIVE, ['cumulativeSum'], {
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

/** Sleep for the night starting on `night` (6 PM that evening to 2 PM next day): when you fell asleep and how long. */
async function sleepFor(hk: HK, night: string): Promise<{ asleep: string; minutes: number } | null> {
  const start = new Date(dayStart(night).getTime() + 18 * 3600e3);
  const end = new Date(dayStart(night).getTime() + 38 * 3600e3);
  const samples = await hk.queryCategorySamples(SLEEP, { filter: { date: { startDate: start, endDate: end } }, limit: 0, ascending: true });
  const asleep = samples.filter((s) => ASLEEP.has(Number(s.value)));
  if (!asleep.length) return null;
  const first = asleep.reduce((a, b) => (new Date(a.startDate) < new Date(b.startDate) ? a : b));
  const minutes = asleep.reduce((m, s) => m + (new Date(s.endDate).getTime() - new Date(s.startDate).getTime()) / 60000, 0);
  return { asleep: new Date(first.startDate).toISOString(), minutes: Math.round(minutes) };
}

export type HealthReading = {
  avgActive7: number | null;
  todayActive: number;
  /** Active kcal for each of the last 14 full days (days with none are left out). */
  active: Record<string, number>;
  steps: Record<string, number>;
  sleep: Record<string, { asleep: string; minutes: number }>;
};

/**
 * Today's active calories so far, plus the average over the last 7 full days.
 * Days with no data (phone left at home, no Watch) are skipped from the average.
 * Note: if permission was denied, HealthKit simply returns no data.
 */
export async function readActiveEnergy(): Promise<HealthReading | null> {
  const hk = await load();
  if (!hk) return null;
  const t = today();
  const todayActive = await activeBetween(hk, dayStart(t), new Date());
  const days: number[] = [];
  const active: Record<string, number> = {};
  for (let i = 1; i <= 14; i++) {
    const d = addDays(t, -i);
    const kcal = await activeBetween(hk, dayStart(d), dayStart(addDays(d, 1))).catch(() => 0);
    if (kcal > 0) active[d] = Math.round(kcal);
    if (kcal > 0 && i <= 7) days.push(kcal);
  }
  // Steps for today and the last 7 days (for the daily report card). Days with none are left out.
  const steps: Record<string, number> = {};
  for (let i = 0; i <= 7; i++) {
    const d = addDays(t, -i);
    const n = await stepsBetween(hk, dayStart(d), i === 0 ? new Date() : dayStart(addDays(d, 1))).catch(() => 0);
    if (n > 0) steps[d] = n;
  }
  // Sleep for the last 7 nights (if the watch is worn to bed).
  const sleep: Record<string, { asleep: string; minutes: number }> = {};
  for (let i = 1; i <= 7; i++) {
    const night = addDays(t, -i);
    const s = await sleepFor(hk, night).catch(() => null);
    if (s) sleep[night] = s;
  }
  const avgActive7 = days.length >= 3 ? days.reduce((a, b) => a + b, 0) / days.length : null;
  return { avgActive7: avgActive7 === null ? null : Math.round(avgActive7), todayActive: Math.round(todayActive), active, steps, sleep };
}
