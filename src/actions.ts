import { uid, weekdayOf } from './calc';
import { AppData, DayPlan, FoodEntry, Meal, PlanItem } from './types';

// ---------- the weekly plan (same every week) ----------

/** Planned foods for a weekday (0 = Sunday) and meal. */
export function plannedOn(d: AppData, weekday: number, meal: Meal): PlanItem[] {
  return d.weekPlan[String(weekday)]?.[meal] ?? [];
}

/** Planned foods for a calendar date (looks up that date's weekday). */
export function plannedFor(d: AppData, date: string, meal: Meal): PlanItem[] {
  return plannedOn(d, weekdayOf(date), meal);
}

// ---------- skipping a meal ----------

export function isSkipped(d: AppData, date: string, meal: Meal): boolean {
  return !!d.mealsSkipped?.[date]?.includes(meal);
}

/** Skip (or un-skip) a meal for one date: no reminders, done on the checklist, not graded on the report card. */
export function setMealSkipped(d: AppData, date: string, meal: Meal, on: boolean): AppData {
  const cur = d.mealsSkipped?.[date] ?? [];
  if (cur.includes(meal) === on) return d;
  const mealsSkipped = { ...(d.mealsSkipped ?? {}), [date]: on ? [...cur, meal] : cur.filter((m) => m !== meal) };
  if (!mealsSkipped[date].length) delete mealsSkipped[date];
  // Keep the last ~90 days only.
  const keys = Object.keys(mealsSkipped).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - 90))) delete mealsSkipped[old];
  return { ...d, mealsSkipped };
}

export function isEaten(d: AppData, date: string, itemId: string): boolean {
  return !!d.planEaten[date]?.[itemId];
}

function setMeal(d: AppData, weekday: number, meal: Meal, items: PlanItem[]): AppData {
  const k = String(weekday);
  return { ...d, weekPlan: { ...d.weekPlan, [k]: { ...(d.weekPlan[k] ?? {}), [meal]: items } } };
}

export function addPlanItem(d: AppData, weekday: number, meal: Meal, item: Omit<PlanItem, 'id'>): AppData {
  return setMeal(d, weekday, meal, [...plannedOn(d, weekday, meal), { ...item, id: uid() }]);
}

/** Edits a planned food in place (amount, name), optionally moving it to another meal the same day. */
export function updatePlanItem(d: AppData, weekday: number, meal: Meal, item: PlanItem, toMeal: Meal = meal): AppData {
  const kept = plannedOn(d, weekday, meal).map((x) => (x.id === item.id ? item : x));
  if (toMeal === meal) return setMeal(d, weekday, meal, kept);
  const moved = setMeal(d, weekday, meal, kept.filter((x) => x.id !== item.id));
  return setMeal(moved, weekday, toMeal, [...plannedOn(moved, weekday, toMeal), item]);
}

/** Removes a food from the weekly plan. Anything already eaten stays in the diary. */
export function removePlanItem(d: AppData, weekday: number, meal: Meal, id: string): AppData {
  return setMeal(d, weekday, meal, plannedOn(d, weekday, meal).filter((x) => x.id !== id));
}

/** Copies one weekday's plan onto other weekdays (replacing what they had). */
export function copyDay(d: AppData, from: number, to: number[]): AppData {
  const src = d.weekPlan[String(from)] ?? {};
  const weekPlan = { ...d.weekPlan };
  for (const day of to) {
    if (day === from) continue;
    const copy: DayPlan = {};
    for (const [meal, items] of Object.entries(src)) {
      copy[meal as Meal] = (items ?? []).map((x) => ({ ...x, id: uid() }));
    }
    weekPlan[String(day)] = copy;
  }
  return { ...d, weekPlan };
}

// ---------- ticking off what you ate (per date) ----------

/** Ticking a planned food logs it to that day's diary; unticking removes the entry. */
export function togglePlanEaten(d: AppData, date: string, meal: Meal, id: string): AppData {
  const item = plannedFor(d, date, meal).find((x) => x.id === id);
  if (!item) return d;
  const day = { ...(d.planEaten[date] ?? {}) };
  const existing = day[id];
  if (existing) {
    delete day[id];
    return { ...d, planEaten: { ...d.planEaten, [date]: day }, entries: d.entries.filter((e) => e.id !== existing) };
  }
  const entry: FoodEntry = {
    id: uid(),
    date,
    meal,
    name: item.name,
    servings: item.servings,
    amount: item.amount,
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
    savedFoodId: item.savedFoodId,
  };
  day[id] = entry.id;
  return { ...d, planEaten: { ...d.planEaten, [date]: day }, entries: [...d.entries, entry] };
}

/** The diary entry on `date` that a planned food (from any weekday) was quick-logged to, if any. */
export function quickLogged(d: AppData, date: string, meal: Meal, item: PlanItem): FoodEntry | undefined {
  const ticked = d.planEaten[date]?.[item.id];
  if (ticked) return d.entries.find((e) => e.id === ticked);
  return d.entries.find((e) => e.date === date && e.meal === meal && e.name === item.name && e.servings === item.servings);
}

/** Plan tab "Log today": logs any day's planned food to `date`'s diary (ticks it if it's on that day's plan). Tapping again undoes it. */
export function quickLogPlanItem(d: AppData, date: string, meal: Meal, item: PlanItem): AppData {
  if (plannedFor(d, date, meal).some((x) => x.id === item.id)) return togglePlanEaten(d, date, meal, item.id);
  const existing = quickLogged(d, date, meal, item);
  if (existing) return removeEntry(d, existing.id);
  const entry: FoodEntry = {
    id: uid(),
    date,
    meal,
    name: item.name,
    servings: item.servings,
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
    savedFoodId: item.savedFoodId,
  };
  return { ...d, entries: [...d.entries, entry] };
}

/** Deleting a diary entry that came from the plan also un-ticks it. */
export function removeEntry(d: AppData, entryId: string): AppData {
  const e = d.entries.find((x) => x.id === entryId);
  const next: AppData = { ...d, entries: d.entries.filter((x) => x.id !== entryId) };
  const day = e && next.planEaten[e.date];
  if (day) {
    const cleaned = Object.fromEntries(Object.entries(day).filter(([, v]) => v !== entryId));
    next.planEaten = { ...next.planEaten, [e.date]: cleaned };
  }
  return next;
}
