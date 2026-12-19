// Recipes are saved foods with ingredients and instructions; their macros are per serving.
import { sumMacros } from './calc';
import { AppData, Macros, Recipe, SavedFood } from './types';

export const recipeFor = (data: AppData, savedFoodId?: string): SavedFood | null => {
  if (!savedFoodId) return null;
  const f = data.savedFoods.find((x) => x.id === savedFoodId);
  return f?.recipe ? f : null;
};

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Nutrition for one serving of a recipe. */
export function perServing(recipe: Recipe): Macros {
  const t = sumMacros(recipe.ingredients);
  const n = Math.max(1, recipe.servings);
  return { calories: Math.round(t.calories / n), protein: r1(t.protein / n), carbs: r1(t.carbs / n), fat: r1(t.fat / n) };
}

/** Instructions as steps: one per non-empty line, without any numbering you typed. */
export function steps(recipe: Recipe): string[] {
  return recipe.instructions
    .split('\n')
    .map((l) => l.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').trim())
    .filter(Boolean);
}
