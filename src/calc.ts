import { ACTIVITY, AppData, Macros, Profile, Units, WeighIn, Workout } from './types';

export const KG_PER_LB = 0.45359237;
export const ML_PER_OZ = 29.5735;
const KCAL_PER_KG_FAT = 7700;

// ---------- dates ----------
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function today(): string {
  return toISODate(new Date());
}
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + n));
}
export function prettyDate(iso: string): string {
  const t = today();
  if (iso === t) return 'Today';
  if (iso === addDays(t, -1)) return 'Yesterday';
  if (iso === addDays(t, 1)) return 'Tomorrow';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

// ---------- units ----------
export function kgToDisplay(kg: number, units: Units): number {
  return units === 'imperial' ? kg / KG_PER_LB : kg;
}
export function displayToKg(v: number, units: Units): number {
  return units === 'imperial' ? v * KG_PER_LB : v;
}
export function weightUnit(units: Units): string {
  return units === 'imperial' ? 'lb' : 'kg';
}
export function fmtWeight(kg: number, units: Units): string {
  return `${kgToDisplay(kg, units).toFixed(1)} ${weightUnit(units)}`;
}
export function fmtWater(ml: number, units: Units): string {
  return units === 'imperial' ? `${Math.round(ml / ML_PER_OZ)} oz` : `${Math.round(ml)} ml`;
}

// ---------- targets ----------
export function currentWeightKg(data: AppData): number {
  const latest = latestWeighIn(data.weighIns);
  return latest ? latest.kg : data.profile.startWeightKg;
}

export function latestWeighIn(w: WeighIn[]): WeighIn | undefined {
  return [...w].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
}

/** Mifflin-St Jeor resting metabolic rate. */
export function bmr(p: Profile, weightKg: number): number {
  const base = 10 * weightKg + 6.25 * p.heightCm - 5 * p.age;
  return p.sex === 'male' ? base + 5 : base - 161;
}

export function tdee(p: Profile, weightKg: number): number {
  const f = ACTIVITY.find((a) => a.key === p.activity)?.factor ?? 1.2;
  return bmr(p, weightKg) * f;
}

/**
 * Daily calories burned. With Apple Health connected (and at least 3 days of data) this is
 * resting burn + your real 7-day average of active calories; otherwise the activity-level estimate.
 */
export function dailyBurn(data: AppData): { kcal: number; fromHealth: boolean } {
  const p = data.profile;
  const w = currentWeightKg(data);
  const h = data.health;
  // Apple Health misses workouts done without the watch, so add those back (averaged over the week).
  if (h.connected && h.avgActive7 !== null)
    return { kcal: bmr(p, w) + h.avgActive7 + untrackedWorkoutKcalWeekly(data) / 7, fromHealth: true };
  return { kcal: tdee(p, w), fromHealth: false };
}

/** Calories a workout burns beyond resting: (METs − 1) × kg × hours. */
export function workoutKcal(w: Workout, kg: number): number {
  return Math.max(0, w.met - 1) * kg * (w.minutes / 60);
}

export function untrackedWorkoutKcalWeekly(data: AppData): number {
  const kg = currentWeightKg(data);
  return data.workouts.filter((w) => !w.tracked).reduce((s, w) => s + workoutKcal(w, kg), 0);
}

export function calorieTarget(data: AppData): number {
  const p = data.profile;
  if (p.calorieOverride && p.calorieOverride > 0) return Math.round(p.calorieOverride);
  const deficit = (p.weeklyLossKg * KCAL_PER_KG_FAT) / 7;
  const floor = p.sex === 'male' ? 1500 : 1200;
  return Math.round(Math.max(floor, dailyBurn(data).kcal - deficit) / 10) * 10;
}

export function macroTargets(data: AppData): Macros {
  const cals = calorieTarget(data);
  const { protein, carbs, fat } = data.profile.macroPct;
  // Protein: your % of calories, but never below your minimum (150 g by default).
  const proteinG = Math.max(Math.round((cals * protein) / 100 / 4), data.profile.proteinMinG ?? 0);
  // Carbs and fat share what's left, in the same ratio as their percentages.
  const rest = Math.max(0, cals - proteinG * 4);
  const cf = carbs + fat || 1;
  return {
    calories: cals,
    protein: proteinG,
    carbs: Math.round((rest * carbs) / cf / 4),
    fat: Math.round((rest * fat) / cf / 9),
  };
}

export function sumMacros(items: (Macros & { servings?: number })[]): Macros {
  return items.reduce(
    (acc, e) => {
      const s = e.servings ?? 1;
      acc.calories += e.calories * s;
      acc.protein += e.protein * s;
      acc.carbs += e.carbs * s;
      acc.fat += e.fat * s;
      return acc;
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
}

/** Rough date the goal weight is reached at the planned rate. */
export function goalEta(data: AppData): string | null {
  const p = data.profile;
  const toLose = currentWeightKg(data) - p.goalWeightKg;
  if (toLose <= 0 || p.weeklyLossKg <= 0) return null;
  const weeks = toLose / p.weeklyLossKg;
  const d = new Date();
  d.setDate(d.getDate() + Math.round(weeks * 7));
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function num(s: string): number {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

// ---------- weeks ----------
/** Monday of the week containing `iso`. */
export function weekStart(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay(); // 0 = Sun
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}
export function weekDays(mondayIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(mondayIso, i));
}
export function dayShort(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' });
}
export function dayNum(iso: string): number {
  return Number(iso.split('-')[2]);
}
export function weekLabel(mondayIso: string): string {
  const [y, m, d] = mondayIso.split('-').map(Number);
  const a = new Date(y, m - 1, d);
  const b = new Date(y, m - 1, d + 6);
  const f = (x: Date) => x.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${f(a)} – ${f(b)}`;
}
export function parseHM(hm: string): { hour: number; minute: number } {
  const [h, m] = hm.split(':').map(Number);
  return { hour: Number.isFinite(h) ? h : 8, minute: Number.isFinite(m) ? m : 0 };
}
export function fmtHM(hm: string): string {
  const { hour, minute } = parseHM(hm);
  const d = new Date(2000, 0, 1, hour, minute);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function shiftTime(hm: string, mins: number): string {
  const { hour, minute } = parseHM(hm);
  const t = (((hour * 60 + minute + mins) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
export function hmToMin(hm: string): number {
  const { hour, minute } = parseHM(hm);
  return hour * 60 + minute;
}
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 0 = Sunday … 6 = Saturday, for a YYYY-MM-DD date. */
export function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}
/** Monday-first order for showing the week. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
