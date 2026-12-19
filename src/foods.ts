// Saving, editing and deleting My foods and recipes, keeping the weekly plan in step.
import { uid } from './calc';
import { AppData, PlanItem, SavedFood } from './types';

const r1 = (x: number) => Math.round(x * 10) / 10;

/** A planned item that used the old version of a food, rescaled to the new numbers. */
function rescale(item: PlanItem, old: SavedFood, f: SavedFood): PlanItem {
  // The plan item can be a measured amount (e.g. "½ cup") rather than one saved serving,
  // so work out how many saved servings it stood for and keep that.
  const k =
    old.calories > 0 ? item.calories / old.calories : old.protein > 0 ? item.protein / old.protein : old.carbs > 0 ? item.carbs / old.carbs : 1;
  const name = item.name === old.name ? f.name : item.name.startsWith(old.name) ? f.name + item.name.slice(old.name.length) : item.name;
  return { ...item, name, calories: Math.round(f.calories * k), protein: r1(f.protein * k), carbs: r1(f.carbs * k), fat: r1(f.fat * k) };
}

/** Add a new food (id '') or save changes to an existing one. Past diary entries are left as they were. */
export function saveFood(d: AppData, f: SavedFood): AppData {
  if (!f.id) return { ...d, savedFoods: [...d.savedFoods, { ...f, id: uid() }] };
  const old = d.savedFoods.find((x) => x.id === f.id);
  const savedFoods = d.savedFoods.map((x) => (x.id === f.id ? f : x));
  if (!old) return { ...d, savedFoods };
  const weekPlan = Object.fromEntries(
    Object.entries(d.weekPlan).map(([wd, day]) => [
      wd,
      Object.fromEntries(Object.entries(day).map(([meal, items]) => [meal, (items ?? []).map((x) => (x.savedFoodId === f.id ? rescale(x, old, f) : x))])),
    ])
  );
  return { ...d, weekPlan, savedFoods };
}

/** Remove a food from My foods. Planned meals and past entries keep their own copy of the numbers. */
export function deleteFood(d: AppData, id: string): AppData {
  return { ...d, savedFoods: d.savedFoods.filter((x) => x.id !== id) };
}

/** Plan slots that use this food, e.g. 3 (to warn before deleting). */
export function plannedCount(d: AppData, id: string): number {
  let n = 0;
  for (const day of Object.values(d.weekPlan)) for (const items of Object.values(day)) n += (items ?? []).filter((x) => x.savedFoodId === id).length;
  return n;
}
