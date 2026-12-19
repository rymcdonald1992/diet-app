import { plannedOn } from './actions';
import { WEEK_ORDER } from './calc';
import { recipeFor } from './recipes';
import { AppData, MEAL_LABEL, MEALS, Meal } from './types';

export type ShopItem = {
  key: string; // lowercase name, or "x:<id>" for manual extras
  name: string;
  servings: number;
  uses: { weekday: number; meal: Meal }[];
  extra?: boolean;
  recipes?: string[]; // set when this is an ingredient of planned recipes
};

/**
 * Everything in the weekly plan, merged by food name. The plan is the same every week;
 * `monday` only picks which week's ticks and extras to use.
 */
export function shoppingList(data: AppData, monday: string): ShopItem[] {
  const map = new Map<string, ShopItem>();
  for (const weekday of WEEK_ORDER) {
    for (const meal of MEALS) {
      for (const item of plannedOn(data, weekday, meal)) {
        const recipe = recipeFor(data, item.savedFoodId);
        if (recipe?.recipe) {
          // Shop for what goes into the recipe, not the recipe itself.
          for (const ing of recipe.recipe.ingredients) {
            const key = ing.name.trim().toLowerCase();
            if (!key) continue;
            const cur = map.get(key) ?? { key, name: ing.name.trim(), servings: 0, uses: [], recipes: [] };
            if (!cur.recipes) cur.recipes = [];
            if (!cur.recipes.includes(recipe.name)) cur.recipes.push(recipe.name);
            cur.uses.push({ weekday, meal });
            map.set(key, cur);
          }
          continue;
        }
        const key = item.name.trim().toLowerCase();
        if (!key) continue;
        const cur = map.get(key) ?? { key, name: item.name.trim(), servings: 0, uses: [] };
        cur.servings += item.servings;
        cur.uses.push({ weekday, meal });
        map.set(key, cur);
      }
    }
  }
  const planned = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  const extras: ShopItem[] = (data.shopExtras[monday] ?? []).map((x) => ({
    key: `x:${x.id}`,
    name: x.name,
    servings: 0,
    uses: [],
    extra: true,
  }));
  return [...planned, ...extras];
}

export function usesLabel(item: ShopItem): string {
  if (item.extra) return 'Added by you';
  if (item.recipes?.length && !item.servings) return `For ${item.recipes.join(', ')}`;
  const meals = new Set(item.uses.map((u) => MEAL_LABEL[u.meal].toLowerCase()));
  const n = item.uses.length;
  return `${fmtServings(item.servings)} serving${item.servings === 1 ? '' : 's'} · ${n} meal${n === 1 ? '' : 's'} (${[...meals].join(', ')})`;
}

export function fmtServings(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
