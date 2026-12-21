import { plannedOn } from './actions';
import { addDays, weekdayOf } from './calc';
import { recipeFor } from './recipes';
import { AppData, MEAL_LABEL, MEALS, Meal } from './types';

export type ShopItem = {
  key: string; // lowercase name, or "x:<id>" for manual extras
  name: string;
  servings: number;
  uses: { weekday: number; meal: Meal }[];
  extra?: boolean;
  recipes?: string[]; // set when this is an ingredient of planned recipes
  pantry?: boolean; // kept at home (water, salt, spices…): left off the list
};

// Things you don't shop for each week. Matched against the whole name, so "bell pepper",
// "pepperoni" and "coconut water" still make the list.
const SPICES =
  'allspice|basil|bay leaves?|cardamom|cayenne|chili flakes|chilli flakes|red pepper flakes|chili powder|chilli powder|cinnamon|cloves|coriander|cumin|curry powder|dill|fennel seeds?|garam masala|garlic powder|garlic salt|ginger powder|herbes de provence|italian seasoning|mustard seeds?|nutmeg|onion powder|oregano|paprika|smoked paprika|parsley flakes|rosemary|sage|tarragon|thyme|turmeric|everything bagel seasoning|taco seasoning|cajun seasoning|old bay|msg';
const PANTRY = new RegExp(
  `^(?:(?:ground|dried|dry|fresh ?ground|crushed|whole|a pinch of|pinch of|dash of)\\s+)*(?:water|tap water|cold water|hot water|warm water|boiling water|ice|ice cubes|salt|sea salt|kosher salt|table salt|pink salt|himalayan salt|pepper|black pepper|white pepper|cracked pepper|cracked black pepper|peppercorns|salt (?:and|&) pepper|salt\\s*/\\s*pepper|cooking spray|non-?stick spray|${SPICES})(?:\\s*\\(.*\\))?(?:,? to taste)?$`,
);
const SEASONING = /\b(?:seasoning|spice mix|spice blend|spices)$/;

/** Whether a food is a pantry staple you don't need to buy each week (built-in guess). */
export function isStaple(name: string): boolean {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return PANTRY.test(n) || SEASONING.test(n);
}

/** On the list or not: your own choice wins, otherwise the built-in staples guess. */
export const inPantry = (data: AppData, item: ShopItem) => !item.extra && (data.shopPantry?.[item.key] ?? isStaple(item.name));

/** The day the Shop tab shops for: tomorrow (the list moves on every day). */
export const shopDayFor = (date: string) => addDays(date, 1);

/**
 * Everything planned for one day (`date`), merged by food name. Ticks and extras are kept per day.
 */
export function shoppingList(data: AppData, date: string): ShopItem[] {
  const map = new Map<string, ShopItem>();
  {
    const weekday = weekdayOf(date);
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
  for (const x of planned) x.pantry = inPantry(data, x);
  const extras: ShopItem[] = (data.shopExtras[date] ?? []).map((x) => ({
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
  const meals = [...new Set(item.uses.map((u) => MEAL_LABEL[u.meal].toLowerCase()))].join(', ');
  return `${fmtServings(item.servings)} serving${item.servings === 1 ? '' : 's'} · ${meals}`;
}

export function fmtServings(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
