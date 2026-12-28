// What counts as fast food and as candy/desserts, for the report card.
import { FoodEntry } from './types';

/** Logged with Snap a meal / Fast food or eating out as fast food or takeout (a sit-down restaurant isn't). */
export const isFastFood = (e: FoodEntry) => e.out === 'fast_food' || e.out === 'takeout';

const SWEETS =
  /\b(candy|candies|chocolate|cookies?|cake|cupcakes?|cheesecake|brownies?|donuts?|doughnuts?|ice cream|gelato|milkshakes?|pie|pastry|pastries|croissant|danish|muffins?|pudding|fudge|caramel|toffee|gumm(y|ies)|licorice|marshmallows?|lollipop|jelly beans|sundae|frosting|cinnamon rolls?|churros?|macarons?|tiramisu|dessert|sweets|snickers|m&ms?|reese'?s|kit ?kat|twix|skittles|oreos?|mars bar|kinder|smarties|aero|coffee crisp|timbits|mcflurry|blizzard|frosty)\b/i;
// Not treats even if the name sounds sweet: protein products, savoury "pies", drinks with "cake"…
const NOT_SWEETS = /\b(protein|whey|casein|fairlife|core power|pot pie|meat pie|shepherd|chicken pie|rice cake|crab cake|fish cake|pancake|cocoa powder, unsweetened)\b/i;

/** Candy or a dessert: flagged by the AI when it estimated the food, or by its name. */
export function isSweet(e: FoodEntry): boolean {
  if (e.sweet) return true;
  return SWEETS.test(e.name) && !NOT_SWEETS.test(e.name);
}
