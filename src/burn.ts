// Total burn two ways: resting (BMR) + step-based active calories vs resting + Apple's Active Energy.
import { addDays, dayBurn, today } from './calc';
import { isTaskDone } from './tasks';
import { AppData } from './types';
import { workoutsOn } from './water';

export type BurnDay = {
  date: string;
  partial: boolean; // today: resting burn counted only up to now
  kg: number; // that day's weigh-in (or the latest one before it)
  bmr: number;
  steps: number | null;
  stepActive: number | null;
  appleActive: number | null;
  stepTotal: number | null; // BMR + step-based active
  appleTotal: number | null; // BMR + Apple active
  diff: number | null; // appleTotal − stepTotal
  pct: number | null; // diff as % of stepTotal
  workouts: { name: string; emoji: string; done: boolean }[]; // non-step exercise the step method can miss
};

function compare(bmrKcal: number, stepActive: number | null, appleActive: number | null) {
  const stepTotal = stepActive === null ? null : bmrKcal + stepActive;
  const appleTotal = appleActive === null ? null : bmrKcal + appleActive;
  const diff = stepTotal !== null && appleTotal !== null ? appleTotal - stepTotal : null;
  const pct = diff !== null && stepTotal ? (diff / stepTotal) * 100 : null;
  return { stepTotal, appleTotal, diff, pct };
}

export function burnDay(data: AppData, date: string, now = new Date()): BurnDay {
  const day = dayBurn(data, date);
  const partial = date === today();
  const frac = partial ? (now.getHours() * 60 + now.getMinutes()) / 1440 : 1;
  const b = day.bmr * frac;
  const steps = day.steps;
  const stepActive = day.active;
  const appleActive = data.health.active?.[date] ?? null;
  return {
    date,
    partial,
    kg: day.kg,
    bmr: b,
    steps,
    stepActive,
    appleActive,
    ...compare(b, stepActive, appleActive),
    workouts: workoutsOn(data, date).map((w) => ({ name: w.name, emoji: w.emoji, done: isTaskDone(data, date, `workout:${w.id}`) })),
  };
}

/** Today (so far) and the last 7 full days, plus the 7-day average over days that have both steps and Apple data. */
export function burnComparison(data: AppData, now = new Date()) {
  const t = today();
  const todayRow = burnDay(data, t, now);
  const days = Array.from({ length: 7 }, (_, i) => burnDay(data, addDays(t, -(i + 1)), now));
  const both = days.filter((d) => d.stepActive !== null && d.appleActive !== null);
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const avg = both.length
    ? (() => {
        const b = mean(both.map((d) => d.bmr));
        const stepActive = mean(both.map((d) => d.stepActive!));
        const appleActive = mean(both.map((d) => d.appleActive!));
        return { days: both.length, steps: mean(both.map((d) => d.steps!)), bmr: b, stepActive, appleActive, ...compare(b, stepActive, appleActive) };
      })()
    : null;
  return { today: todayRow, days, avg, workoutDays: days.filter((d) => d.workouts.length).length };
}
