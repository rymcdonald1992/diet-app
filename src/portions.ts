import type { Macros } from './types';
// Standard portions for foods you count rather than weigh (1 egg, 1 banana, 1 slice of toast).
// Weights are USDA FoodData Central household measures. Meat, fish, rice, pasta and the like have
// no entry on purpose: those are logged by weight.

export type Portion = { grams: number; unit: string; plural: string };

type Rule = [RegExp, number, string, string?];

// First match wins, so specific rules come before general ones. Names are matched lowercased.
const RULES: Rule[] = [
  // Eggs (whole eggs only: not dried, frozen, powdered or substitutes)
  [/^egg, white, (raw|cooked)/, 33, 'large egg white'],
  [/^egg, yolk, (raw|cooked)/, 17, 'large egg yolk'],
  [/^egg, whole, (raw, fresh|cooked, (fried|hard-boiled|poached|scrambled))/, 50, 'large egg'],
  [/^(fried|boiled|hard-boiled|poached|scrambled) eggs?\b/, 50, 'large egg'],
  [/^egg$/, 50, 'large egg'],

  // Bread & baked goods
  [/^crackers?, melba/, 5, 'melba toast'],
  [/^bread, pita|^pita\b/, 60, 'pita'],
  [/^bread, (chapati|roti)/, 40, 'roti'],
  [/^bread, naan|^naan\b/, 90, 'naan'],
  [/^bread, paratha/, 80, 'paratha'],
  [/^bread, roll\b/, 43, 'roll'],
  [/^bread, cornbread|^cornbread/, 65, 'piece'],
  [/^english muffins?\b|^muffins?, english\b/, 57, 'English muffin'],
  [/^bread\b(?!.*(cutlet|stuffing|pudding|sticks?|soup|cubes))/, 28, 'slice'],
  [/^toast\b/, 28, 'slice'],
  [/^bagels?\b/, 105, 'bagel'],
  [/^tortillas?, .*corn\b|^corn tortilla/, 26, 'corn tortilla'],
  [/^tortillas?\b|^flour tortilla/, 49, 'tortilla (8")'],
  [/^croissants?\b/, 57, 'croissant'],
  [/^rolls?, (dinner|hamburger|hotdog|hot dog)/, 43, 'roll'],
  [/^waffles?, .*(frozen|ready-to-heat|toasted)/, 35, 'waffle'],
  [/^rice cakes?\b|^snacks, rice cakes/, 9, 'rice cake'],

  // Fruit
  [/^bananas?, raw/, 118, 'medium banana'],
  [/^banana$/, 118, 'medium banana'],
  [/^apples?, raw\b/, 182, 'medium apple'],
  [/^apple$/, 182, 'medium apple'],
  [/^oranges?, raw\b/, 140, 'orange'],
  [/^orange$/, 140, 'orange'],
  [/^tangerines?, .*raw|^mandarin \/|^clementines?, raw/, 74, 'mandarin'],
  [/^pears?, raw\b|^pear$/, 178, 'medium pear'],
  [/^peaches?, (yellow, )?raw\b|^peach$/, 150, 'medium peach'],
  [/^nectarines?, raw\b/, 142, 'nectarine'],
  [/^plums?, raw\b/, 66, 'plum'],
  [/^kiwi ?fruit|^kiwis?\b/, 69, 'kiwi'],
  [/^apricots?, raw\b/, 35, 'apricot'],
  [/^grapefruit, raw\b/, 123, 'half grapefruit', 'half grapefruits'],
  [/^avocados?, raw\b|^avocado$/, 150, 'avocado'],
  [/^lemons?, raw\b/, 58, 'lemon'],
  [/^limes?, raw\b/, 67, 'lime'],
  [/^dates?, (medjool|deglet)/, 24, 'date'],
  [/^figs?, raw\b/, 50, 'fig'],
  [/^strawberries, raw\b/, 12, 'strawberry', 'strawberries'],

  // Vegetables you'd count
  [/^potatoes?, baked\b|^potato, baked|^baked potato/, 173, 'medium potato'],
  [/^potatoes?, (boiled|microwaved)\b/, 167, 'medium potato'],
  [/^sweet ?potato(es)?, (cooked|baked)\b/, 114, 'medium sweet potato'],
  [/^tomatoes?, (red, )?(ripe, )?raw\b(?!.*(cherry|grape))/, 123, 'medium tomato'],
  [/^tomatoes?, cherry|^cherry tomato/, 17, 'cherry tomato'],
  [/^carrots?, (baby, )?raw\b/, 61, 'medium carrot'],
  [/^onions?, raw\b/, 110, 'medium onion'],
  [/^peppers?, (sweet|bell), (green|red|yellow|orange), raw\b|^bell pepper/, 119, 'medium pepper'],
  [/^cucumbers?, .*raw\b/, 301, 'cucumber'],
  [/^corn, sweet, .*(kernels on cob|on-the-cob|ear)|^corn on the cob/, 103, 'ear of corn', 'ears of corn'],
  [/^pickles?, cucumber, dill/, 35, 'pickle spear'],

  // Meat / dairy items that come in countable pieces
  [/^bacon\b.*cooked|^pork, cured, bacon.*cooked/, 8, 'slice'],
  [/^turkey bacon|^bacon, turkey/, 8, 'slice'],
  [/^sausage.*link|^pork sausage.*link/, 23, 'link'],
  [/^frankfurter|^hot ?dog\b(?!.*bun)/, 45, 'hot dog'],
  [/^cheese, (american|pasteurized process).*slice|^cheese slices?/, 21, 'slice'],
  [/^cheese, (mozzarella|string).*string|^string cheese/, 28, 'stick'],
  [/^yogurt, greek\b.*(container|single)/, 170, 'container'],

  // Snacks & sweets
  [/^cookies?, chocolate chip/, 16, 'cookie'],
  [/^cookies?, oatmeal/, 18, 'cookie'],
  [/^cookies?, (sugar|peanut butter|shortbread)/, 16, 'cookie'],
  [/^crackers?, (saltines?|standard snack-type)/, 3, 'cracker'],
  [/^candies?, .*bar\b|^chocolate bar|candy bar/, 45, 'bar'],
  [/^(granola|protein) bars?\b|^snacks, granola bars?/, 40, 'bar'],
  [/^doughnuts?|^donuts?/, 60, 'doughnut'],
  [/^muffins?, /, 113, 'muffin'],
  [/^pancakes?, (plain|buttermilk|prepared|frozen)/, 38, 'pancake (4")'],
];

function pluralOf(unit: string): string {
  // "large egg" -> "large eggs", "slice" -> "slices", "medium potato" -> "medium potatoes"
  const words = unit.split(' ');
  const i = words.findIndex((w) => w.startsWith('(')); // keep "(8")" etc. at the end
  const head = i >= 0 ? words.slice(0, i) : words;
  const tail = i >= 0 ? words.slice(i) : [];
  const last = head[head.length - 1];
  const pl = /(o|ch|sh|s|x)$/.test(last) ? last + 'es' : /[^aeiou]y$/.test(last) ? last.slice(0, -1) + 'ies' : last + 's';
  return [...head.slice(0, -1), pl, ...tail].join(' ');
}

// Never countable, whatever the food: mixes, dough, juice, chips, powders and so on.
const NEVER = /\b(dry mix|mix, dry|dough|batter|juice|chips|crumbs|powder(ed)?|dried|dehydrated|canned|frozen, (pasteurized|salted|sugared)|omelet|substitute|flour\b(?!.* tortilla))/;

const cache = new Map<string, Portion | null>();

/** The countable portion for a food (e.g. 1 large egg = 50 g), or null if it should be weighed. */
export function portionFor(name: string): Portion | null {
  const n = name.toLowerCase();
  if (cache.has(n)) return cache.get(n)!;
  let out: Portion | null = null;
  for (const [re, grams, unit, plural] of NEVER.test(n) && !/prepared|tortilla/.test(n) ? [] : RULES) {
    if (re.test(n)) {
      out = { grams, unit, plural: plural ?? pluralOf(unit) };
      break;
    }
  }
  cache.set(n, out);
  return out;
}

/** "1 large egg", "3 large eggs", "1.5 slices" */
export function countLabel(p: Portion, count: number): string {
  const c = Math.round(count * 100) / 100;
  return `${c} ${c === 1 ? p.unit : p.plural}`;
}

// ---- Spoons and cups ----
// Grams in one tablespoon, by ingredient (USDA household measures). 1 tsp = ⅓ tbsp, 1 cup = 16 tbsp.
const TBSP: [RegExp, number][] = [
  [/peanut butter|almond butter|nut butter|cashew butter|sunflower seed butter|tahini/, 16],
  [/\boil\b|shortening|lard/, 13.6],
  [/\bbutter\b(?!milk| beans)(?!.*(peanut|almond|nut|cashew|sunflower))/, 14.2],
  [/margarine|ghee/, 14],
  [/honey/, 21],
  [/syrup|molasses|agave/, 20],
  [/jam|jelly|preserves|marmalade/, 20],
  [/sugars?, (powdered|confectioners)|icing sugar/, 7.5],
  [/sugars?, brown|brown sugar/, 13.8],
  [/\bsugars?\b/, 12.5],
  [/\bflour\b/, 7.8],
  [/cornstarch|corn starch/, 8],
  [/cocoa/, 5.4],
  [/baking powder|baking soda|leavening/, 13.8],
  [/\bsalt\b(?!ed)/, 18],
  [/pepper, (black|white)|spices?\b|cinnamon|paprika|cumin|chili powder|curry powder|garlic powder|onion powder|oregano|basil, dried|thyme|turmeric|ginger, ground|nutmeg|seasoning/, 6.5],
  [/mayonnaise|mayo\b/, 13.8],
  [/ketchup|catsup/, 17],
  [/mustard/, 15],
  [/soy sauce|tamari|fish sauce|worcestershire/, 16],
  [/vinegar/, 15],
  [/hot sauce|sriracha|salsa|sauce|dressing/, 16],
  [/sour cream/, 12],
  [/cream cheese/, 14.5],
  [/parmesan.*grated|grated.*parmesan/, 5],
  [/cheese.*shredded|shredded.*cheese/, 7],
  [/\bcream\b/, 15],
  [/yogurt|yoghurt|milk|buttermilk|kefir/, 15.3],
  [/protein powder|whey|casein/, 7],
  [/oats|oatmeal|rolled/, 5],
  [/\bbeans?\b|lentils|chickpeas|garbanzo/, 16],
  [/chia/, 12],
  [/flax/, 7],
  [/seeds/, 9],
  [/nuts|almonds|walnuts|pecans|cashews|peanuts/, 8],
  [/rice, .*(raw|uncooked|dry)/, 12],
  [/quinoa, uncooked|quinoa, raw/, 11],
  [/water|broth|stock|juice|coffee|tea\b/, 15],
];

/** Grams in one tablespoon of a food. Unknown foods use water (15 g), which is close for most liquids and sauces. */
export function tbspGrams(name: string): number {
  return tbspKnown(name) ?? 15;
}

/** Grams in one tablespoon, only if this kind of food is in the table. */
function tbspKnown(name: string): number | undefined {
  const n = name.toLowerCase();
  for (const [re, g] of TBSP) if (re.test(n)) return g;
  return undefined;
}

export type AmountUnit = 'g' | 'oz' | 'tbsp' | 'tsp' | 'cup';
export const OZ_G = 28.3495;

/** Grams in one of `unit` for this food. */
export function unitGrams(name: string, unit: AmountUnit): number {
  if (unit === 'g') return 1;
  if (unit === 'oz') return OZ_G;
  const tb = tbspGrams(name);
  return unit === 'tbsp' ? tb : unit === 'tsp' ? tb / 3 : tb * 16;
}

// ---- Measuring a saved food by its serving size ----
// A saved food knows one serving ("1 cup (250 mL)", "2 tbsp (32 g)", "30 g"), so it can be measured in
// cups, spoons, ml, g or oz too: the amount is turned into a number of servings.

export type ServingUnit = 'serving' | 'cup' | 'tbsp' | 'tsp' | 'ml' | 'g' | 'oz';

const VOL_ML: Record<string, number> = { cup: 236.588, tbsp: 14.787, tsp: 4.929, ml: 1, l: 1000, floz: 29.574 };
const MASS_G: Record<string, number> = { g: 1, kg: 1000, oz: OZ_G, lb: 453.592 };
const FRAC: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125 };

const MEASURE_RE =
  /(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+|[½⅓⅔¼¾⅛])\s*([½⅓⅔¼¾⅛])?\s*(fl\.?\s*oz|fluid ounces?|cups?|tablespoons?|tbsps?|tbs|teaspoons?|tsps?|millilit(?:re|er)s?|ml|lit(?:re|er)s?|l|kilograms?|kg|grams?|g|ounces?|oz|pounds?|lbs?)(?![a-z])/gi;

function parseQty(q: string, frac?: string): number {
  q = q.trim();
  let v: number;
  if (FRAC[q] !== undefined) v = FRAC[q];
  else if (q.includes('/')) {
    const parts = q.split(/\s+/);
    const [a, b] = parts[parts.length - 1].split('/').map(Number);
    v = (parts.length > 1 ? Number(parts[0]) : 0) + (b ? a / b : 0);
  } else v = Number(q);
  return v + (frac ? FRAC[frac] ?? 0 : 0);
}

function unitKey(u: string): string {
  const x = u.toLowerCase().replace(/\s+/g, ' ');
  if (/^fl|^fluid/.test(x)) return 'floz';
  if (/^cup/.test(x)) return 'cup';
  if (/^tablespoon|^tbs/.test(x)) return 'tbsp';
  if (/^teaspoon|^tsp/.test(x)) return 'tsp';
  if (/^millilit|^ml$/.test(x)) return 'ml';
  if (/^lit|^l$/.test(x)) return 'l';
  if (/^kilo|^kg$/.test(x)) return 'kg';
  if (/^gram|^g$/.test(x)) return 'g';
  if (/^ounce|^oz$/.test(x)) return 'oz';
  return 'lb';
}

/** How many of each unit make one serving, e.g. milk "1 cup (250 mL)" → { serving: 1, cup: 1, tbsp: 16, ml: 250, g: ≈259 }. */
export type ServingScale = { per: Partial<Record<ServingUnit, number>>; guessed: ServingUnit[] };

export function servingScale(name: string, serving: string): ServingScale {
  const per: Partial<Record<ServingUnit, number>> = { serving: 1 };
  const guessed: ServingUnit[] = [];
  const text = serving.trim();
  let metricMl: number | undefined; // "250 mL"
  let exactMl: number | undefined; // "8 fl oz"
  let spoonMl: number | undefined; // "1 cup"
  let g: number | undefined;
  let spoon: { qty: number; unit: string } | undefined; // the label's own cup/tbsp/tsp
  let startsWithMeasure = false;
  for (const m of text.matchAll(MEASURE_RE)) {
    const qty = parseQty(m[1], m[2]);
    if (!(qty > 0)) continue;
    const u = unitKey(m[3]);
    if (m.index === 0) startsWithMeasure = true;
    if (u === 'cup' || u === 'tbsp' || u === 'tsp') {
      if (!spoon) {
        spoon = { qty, unit: u };
        spoonMl = qty * VOL_ML[u];
      }
    } else if (u === 'floz') exactMl ??= qty * VOL_ML.floz;
    else if (u in VOL_ML) metricMl ??= qty * VOL_ML[u];
    else g ??= qty * MASS_G[u];
  }
  let ml = metricMl ?? exactMl ?? spoonMl;
  // Metric labels: "1 cup (250 mL)" means a 250 mL cup, so 1 cup stays exactly 1 serving.
  let cupScale = 1;
  if (spoon && ml) {
    const f = ml / (spoon.qty * VOL_ML[spoon.unit]);
    if (f > 0.9 && f < 1.12) cupScale = f;
  }
  // Fill in volume from weight (or weight from volume) with this food's typical density.
  const density = tbspGrams(name) / VOL_ML.tbsp; // g per ml
  // Known foods (milk, oil, honey…) convert reliably; anything else is assumed to weigh like water.
  const known = tbspKnown(name) !== undefined;
  if (ml === undefined && g !== undefined && startsWithMeasure) {
    ml = g / density;
    if (!known) guessed.push('cup', 'tbsp', 'tsp', 'ml');
  }
  if (g === undefined && ml !== undefined) {
    g = ml * density;
    if (!known) guessed.push('g', 'oz');
  }
  if (ml !== undefined) {
    per.cup = ml / (VOL_ML.cup * cupScale);
    per.tbsp = ml / (VOL_ML.tbsp * cupScale);
    per.tsp = ml / (VOL_ML.tsp * cupScale);
    per.ml = ml;
  }
  if (g !== undefined) {
    per.g = g;
    per.oz = g / OZ_G;
  }
  return { per, guessed };
}

/** 0.5 → "½", 1.25 → "1¼", 0.3 → "0.3" */
export function niceQty(v: number): string {
  const whole = Math.floor(v + 1e-9);
  const rest = Math.round((v - whole) * 100) / 100;
  const f = ({ 0.25: '¼', 0.5: '½', 0.75: '¾', 0.33: '⅓', 0.67: '⅔' } as Record<string, string>)[String(rest)];
  if (rest === 0) return String(whole);
  if (f) return whole ? `${whole}${f}` : f;
  return String(Math.round(v * 100) / 100);
}

/** What follows a food's name in a list: "· ½ cup" when measured, "×2" for servings. */
export function amountSuffix(x: { servings: number; amount?: string }): string {
  if (x.amount) return ` · ${x.amount}`;
  return x.servings !== 1 ? ` ×${x.servings}` : '';
}

// ---------- editing a planned food's amount ----------

const GLYPH: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const MEASURE_UNIT = /^(g|oz|ml|mL|cups?|tbsp|tsp)$/;

/** "1½" → 1.5, "½" → 0.5, "150" → 150. NaN if it isn't a number. */
function parseAmountQty(q: string): number {
  const m = q.match(/^(\d+(?:\.\d+)?)?\s*([¼½¾⅓⅔])?$/);
  if (!m || (!m[1] && !m[2])) return NaN;
  return (m[1] ? Number(m[1]) : 0) + (m[2] ? GLYPH[m[2]] : 0);
}

/** How a planned or logged food is measured, so its amount can be edited in the same unit. */
export type Measure = {
  qty: number;
  unit: string; // "g", "mL", "cup"… or "servings"
  /** 'amount': the "· 150 mL" label; 'name': "Food · 85 g" baked into the name; 'servings': a plain ×N. */
  where: 'amount' | 'name' | 'servings';
  step: number;
};

const STEP: Record<string, number> = { g: 5, ml: 25, oz: 0.5, cup: 0.25, cups: 0.25, tbsp: 0.5, tsp: 0.5 };

export function measureOf(x: { name: string; servings: number; amount?: string }): Measure {
  const am = x.amount?.match(/^(\S+)\s+(\S+)$/);
  if (am && MEASURE_UNIT.test(am[2]) && !isNaN(parseAmountQty(am[1]))) {
    return { qty: parseAmountQty(am[1]), unit: am[2], where: 'amount', step: STEP[am[2].toLowerCase()] ?? 1 };
  }
  const nm = x.name.match(/ · (\S+) (g|oz|ml|mL|cups?|tbsp|tsp)$/);
  if (nm && !isNaN(parseAmountQty(nm[1]))) return { qty: parseAmountQty(nm[1]), unit: nm[2], where: 'name', step: STEP[nm[2].toLowerCase()] ?? 1 };
  return { qty: x.servings, unit: 'servings', where: 'servings', step: Number.isInteger(x.servings) && x.servings >= 1 ? 1 : 0.5 };
}

/** An amount written the way you'd measure it: whole grams and mL, fractions for cups and spoons. */
export function fmtQty(v: number, unit: string): string {
  const u = unit.toLowerCase();
  if (u === 'g' || u === 'ml') return String(Math.round(v));
  if (u === 'oz') return String(Math.round(v * 10) / 10);
  return niceQty(v);
}

/** The food with its amount changed to `qty` (in the unit from measureOf); calories and macros follow. */
export function withQty<T extends Macros & { name: string; servings: number; amount?: string }>(x: T, qty: number): T {
  const m = measureOf(x);
  if (!(qty > 0) || !(m.qty > 0)) return x;
  const f = qty / m.qty;
  if (m.where === 'servings') return { ...x, servings: Math.round(qty * 10000) / 10000 };
  if (m.where === 'amount') return { ...x, servings: Math.round(x.servings * f * 10000) / 10000, amount: `${fmtQty(qty, m.unit)} ${m.unit}` };
  // Amount baked into the name: the macros are for that amount, so scale them and rename.
  return {
    ...x,
    name: x.name.replace(/ · \S+ (g|oz|ml|mL|cups?|tbsp|tsp)$/, ` · ${fmtQty(qty, m.unit)} ${m.unit}`),
    calories: x.calories * f,
    protein: x.protein * f,
    carbs: x.carbs * f,
    fat: x.fat * f,
  };
}
