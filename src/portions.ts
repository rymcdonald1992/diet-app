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
