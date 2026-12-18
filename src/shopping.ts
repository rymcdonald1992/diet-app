import { weekDays } from './calc';
import { AppData, MEAL_LABEL, MEALS, Meal } from './types';

export type ShopItem = {
  key: string; // lowercase name, or "x:<id>" for manual extras
  name: string;
  servings: number;
  uses: { date: string; meal: Meal }[];
  extra?: boolean;
};

/** Everything planned for the week starting `monday`, merged by food name. */
export function shoppingList(data: AppData, monday: string): ShopItem[] {
  const map = new Map<string, ShopItem>();
  for (const date of weekDays(monday)) {
    const day = data.plan[date];
    if (!day) continue;
    for (const meal of MEALS) {
      for (const item of day[meal] ?? []) {
        const key = item.name.trim().toLowerCase();
        if (!key) continue;
        const cur = map.get(key) ?? { key, name: item.name.trim(), servings: 0, uses: [] };
        cur.servings += item.servings;
        cur.uses.push({ date, meal });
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
  const meals = new Set(item.uses.map((u) => MEAL_LABEL[u.meal].toLowerCase()));
  const n = item.uses.length;
  return `${fmtServings(item.servings)} serving${item.servings === 1 ? '' : 's'} · ${n} meal${n === 1 ? '' : 's'} (${[...meals].join(', ')})`;
}

export function fmtServings(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
