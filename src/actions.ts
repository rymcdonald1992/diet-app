import { uid } from './calc';
import { AppData, FoodEntry, Meal, PlanItem } from './types';

function setDayMeal(d: AppData, date: string, meal: Meal, items: PlanItem[]): AppData {
  return { ...d, plan: { ...d.plan, [date]: { ...(d.plan[date] ?? {}), [meal]: items } } };
}

export function addPlanItem(d: AppData, date: string, meal: Meal, item: Omit<PlanItem, 'id'>): AppData {
  const cur = d.plan[date]?.[meal] ?? [];
  return setDayMeal(d, date, meal, [...cur, { ...item, id: uid() }]);
}

export function removePlanItem(d: AppData, date: string, meal: Meal, id: string): AppData {
  const cur = d.plan[date]?.[meal] ?? [];
  const item = cur.find((x) => x.id === id);
  const next = setDayMeal(d, date, meal, cur.filter((x) => x.id !== id));
  return item?.entryId ? { ...next, entries: next.entries.filter((e) => e.id !== item.entryId) } : next;
}

/** Ticking a planned food logs it to the diary; unticking removes that diary entry. */
export function togglePlanEaten(d: AppData, date: string, meal: Meal, id: string): AppData {
  const cur = d.plan[date]?.[meal] ?? [];
  const item = cur.find((x) => x.id === id);
  if (!item) return d;
  if (item.eaten) {
    const next = setDayMeal(d, date, meal, cur.map((x) => (x.id === id ? { ...x, eaten: false, entryId: undefined } : x)));
    return { ...next, entries: next.entries.filter((e) => e.id !== item.entryId) };
  }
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
  const next = setDayMeal(d, date, meal, cur.map((x) => (x.id === id ? { ...x, eaten: true, entryId: entry.id } : x)));
  return { ...next, entries: [...next.entries, entry] };
}

/** Deleting a diary entry that came from the plan un-ticks the planned item. */
export function removeEntry(d: AppData, entryId: string): AppData {
  const e = d.entries.find((x) => x.id === entryId);
  let next: AppData = { ...d, entries: d.entries.filter((x) => x.id !== entryId) };
  if (e) {
    const cur = next.plan[e.date]?.[e.meal];
    if (cur?.some((x) => x.entryId === entryId)) {
      next = setDayMeal(next, e.date, e.meal, cur.map((x) => (x.entryId === entryId ? { ...x, eaten: false, entryId: undefined } : x)));
    }
  }
  return next;
}

/** Copy a whole week's plan (Mon–Sun) onto another week, un-ticked. Existing days in the target are replaced. */
export function copyWeek(d: AppData, fromDays: string[], toDays: string[]): AppData {
  const plan = { ...d.plan };
  fromDays.forEach((from, i) => {
    const src = d.plan[from];
    if (!src) return;
    const copy: AppData['plan'][string] = {};
    for (const [meal, items] of Object.entries(src)) {
      copy[meal as Meal] = (items ?? []).map((x) => ({ ...x, id: uid(), eaten: false, entryId: undefined }));
    }
    plan[toDays[i]] = copy;
  });
  return { ...d, plan };
}
