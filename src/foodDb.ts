// Built-in food database: ~6,500 foods, nutrition per 100 g.
// Source: tempo-food-db (TempoLife, CC-BY-4.0), mostly USDA FoodData Central SR Legacy (public domain).
// Regenerate with scripts/build-foods.py.
import raw from './data/foods.json';

export type DbFood = {
  name: string;
  category: string;
  kcal: number; // per 100 g
  protein: number;
  carbs: number;
  fat: number;
  usda: boolean;
};

type Row = [string, number, number, number, number, number, number];
const db = raw as unknown as { categories: string[]; foods: Row[] };

const FOODS: DbFood[] = db.foods.map(([name, cat, kcal, protein, carbs, fat, usda]) => ({
  name,
  category: db.categories[cat],
  kcal,
  protein,
  carbs,
  fat,
  usda: usda === 1,
}));
const LOWER = FOODS.map((f) => f.name.toLowerCase());

export const DB_SIZE = FOODS.length;
export const DB_CREDIT = 'Food data: USDA FoodData Central (SR Legacy) via TempoLife food dataset (tempolife.app), CC-BY-4.0.';

// Everyday staples that should win for broad searches like "egg", "rice" or "milk".
const STAPLES = new Set(
  [
    'Egg, whole, cooked, hard-boiled', 'Egg, whole, cooked, scrambled', 'Egg, whole, raw, fresh', 'Egg, whole, cooked, fried',
    'Rice, white, long-grain, cooked', 'Rice, brown, long-grain, cooked', 'Bread, white wheat', 'Bread, whole-wheat, toasted',
    'Milk, reduced fat, fluid, 2% milkfat, with added vitamin A and vitamin D', 'Milk, whole, 3.25% milkfat, with added vitamin D',
    'Milk, lowfat, fluid, 1% milkfat, with added vitamin A and vitamin D',
    'Milk, nonfat, fluid, with added vitamin A and vitamin D (fat free or skim)', 'Oats',
    'Potatoes, baked, flesh and skin, without salt', 'Pasta, cooked, without added salt',
    'Beef, ground, 85% lean meat / 15% fat, patty, cooked', 'Cheese, cheddar', 'Butter, salted', 'Avocados, raw, California',
    'Black coffee', 'Oil, olive, salad or cooking', 'Cheese, mozzarella, whole milk', 'Turkey, whole, meat only, cooked, roasted',
    'Fish, tuna, light, canned in water, drained solids', 'Oranges, raw, navels', 'Strawberries, raw', 'Blueberries, raw',
    'Sweet potato, cooked, baked in skin, flesh, without salt', 'Nuts, almonds', 'Bagels, plain, with calcium propionate',
    'Chicken, breast, meat only, cooked, roasted', 'Bananas, raw', 'Apples, raw, with skin', 'Broccoli, raw',
  ].map((s) => s.toLowerCase())
);

const BRAND = /\b[A-Z][A-Z'&.-]{3,}\b/; // USDA lists brands in capitals, e.g. "CHOBANI"
const LOW_PRIORITY = ['baby food', 'babyfood', 'infant formula', 'fast foods', 'restaurant,'];

function hasWord(name: string, tok: string): boolean {
  const i = name.indexOf(tok);
  return i >= 0 && (i === 0 || !/[a-z]/.test(name[i - 1]));
}

/** Simple ranked search: every word must appear; plain, common foods float to the top. */
export function searchFoods(query: string, limit = 60): DbFood[] {
  const toks = query
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t)); // "eggs" -> "egg"
  if (!toks.length) return [];
  const scored: { i: number; score: number }[] = [];
  for (let i = 0; i < FOODS.length; i++) {
    const n = LOWER[i];
    if (!toks.every((t) => n.includes(t))) continue;
    const f = FOODS[i];
    let score = 0;
    if (n.startsWith(toks[0])) score += 30;
    if (n === toks.join(' ')) score += 40;
    // USDA names lead with the food itself: "Rice, white, …" beats "Rice pie".
    const after = n[toks[0].length];
    if (n.startsWith(toks[0]) && (after === ',' || after === ' ' && n[toks[0].length + 1] === '(' || after === undefined)) score += 14;
    if (STAPLES.has(n)) score += 25;
    for (const t of toks) if (hasWord(n, t)) score += 10;
    if (!f.usda) score += 8; // short everyday names ("Greek yogurt", "Basmati rice (cooked)")
    if (BRAND.test(f.name)) score -= 12;
    if (LOW_PRIORITY.some((w) => n.includes(w))) score -= 25;
    if (/\braw\b|\bcooked\b|\bboiled\b|\broasted\b/.test(n)) score += 3;
    score -= n.length / 6;
    scored.push({ i, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => FOODS[s.i]);
}

/** Nutrition for `grams` of a database food. */
export function forGrams(f: DbFood, grams: number) {
  const k = grams / 100;
  const r = (x: number) => Math.round(x * k * 10) / 10;
  return { calories: Math.round(f.kcal * k), protein: r(f.protein), carbs: r(f.carbs), fat: r(f.fat) };
}
