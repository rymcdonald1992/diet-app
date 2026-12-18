export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snacks',
};

export type Macros = {
  calories: number;
  protein: number; // grams
  carbs: number; // grams
  fat: number; // grams
};

export type SavedFood = Macros & {
  id: string;
  name: string;
  serving: string; // e.g. "1 cup", "100 g"
  barcode?: string; // scanning this barcode picks this food straight away
};

/** A packaged food found by barcode (nutrition per 100 g). */
export type ScannedProduct = {
  code: string;
  name: string;
  brand: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  servingGrams?: number;
  servingLabel?: string;
};

export type FoodEntry = Macros & {
  id: string;
  date: string; // YYYY-MM-DD
  meal: Meal;
  name: string;
  servings: number; // macros above are per serving
  savedFoodId?: string;
};

export type WeighIn = { date: string; kg: number };

export type Sex = 'male' | 'female';
export type Units = 'imperial' | 'metric';

export const ACTIVITY = [
  { key: 'sedentary', label: 'Sedentary (desk job)', factor: 1.2 },
  { key: 'light', label: 'Light (1–3 workouts/wk)', factor: 1.375 },
  { key: 'moderate', label: 'Moderate (3–5/wk)', factor: 1.55 },
  { key: 'active', label: 'Very active (6–7/wk)', factor: 1.725 },
] as const;
export type Activity = (typeof ACTIVITY)[number]['key'];

export type Profile = {
  units: Units;
  sex: Sex;
  age: number;
  heightCm: number;
  startWeightKg: number; // used until the first weigh-in
  goalWeightKg: number;
  activity: Activity;
  weeklyLossKg: number; // 0 = maintain
  calorieOverride: number | null;
  macroPct: { protein: number; carbs: number; fat: number }; // sums to 100
  waterGoalMl: number; // used when waterAuto is off
  waterAuto: boolean; // work the water goal out from weight, activity, sweat and workouts
  heavySweat: boolean; // sweats a lot: more water every day and per workout
  habits: string[];
};

/** A weekly workout, e.g. Sunday soccer. Untracked ones (no watch on) are added to calories burned. */
export type Workout = {
  id: string;
  emoji: string;
  name: string;
  weekday: number; // 0 = Sunday … 6 = Saturday
  time: string; // "HH:MM" start
  minutes: number;
  met: number; // intensity (METs): 4 light … 10 very hard
  tracked: boolean; // true if the watch records it (Apple Health already counts it)
};

export type PlanItem = Macros & {
  id: string;
  name: string;
  servings: number;
  savedFoodId?: string;
};

export type DayPlan = Partial<Record<Meal, PlanItem[]>>;

/** The same plan every week: weekday ("0" = Sunday … "6" = Saturday) -> meal -> planned foods. */
export type WeekPlan = Record<string, DayPlan>;

/** What was actually ticked off: date (YYYY-MM-DD) -> plan item id -> diary entry id it created. */
export type PlanEaten = Record<string, Record<string, string>>;

export type ShopExtra = { id: string; name: string };

export type Reminders = {
  meals: boolean;
  times: Record<Meal, string>; // "HH:MM"
  shopping: boolean;
  shopTodayTime: string; // "HH:MM" — daily check: got today's foods?
  shopTomorrowTime: string; // "HH:MM" — daily check: got tomorrow's foods?
  weighNag: boolean; // repeat a weigh-in reminder until today's weight is logged
  weighStart: string; // "HH:MM"
  weighEnd: string; // "HH:MM" (last reminder at or before this)
  weighEvery: number; // minutes between reminders
  water: boolean; // "drink a glass" nudges until today's water goal is hit
  waterStart: string; // "HH:MM"
  waterEnd: string; // "HH:MM"
  waterEvery: number; // minutes
  workoutWater: boolean; // drink-up reminders before and after each workout
};

/** A reminder you create yourself: any text, any times, chosen days or a single date. */
export type CustomReminder = {
  id: string;
  emoji: string;
  title: string;
  body: string;
  enabled: boolean;
  times: string[]; // "HH:MM", one or more per day
  repeat: 'weekly' | 'once';
  days: number[]; // weekly: 1 = Sunday ... 7 = Saturday; all 7 = every day
  date: string; // once: YYYY-MM-DD
};

/** Apple Health sync (read-only: active calories burned). */
export type HealthSync = {
  connected: boolean;
  avgActive7: number | null; // average active kcal over the last 7 full days
  todayActive: number | null; // active kcal so far today
  updatedAt: string | null; // ISO timestamp of last successful read
};

export type AppData = {
  version: 1;
  onboarded: boolean;
  profile: Profile;
  entries: FoodEntry[];
  savedFoods: SavedFood[];
  weighIns: WeighIn[];
  water: Record<string, number>; // date -> ml
  habitsDone: Record<string, string[]>; // date -> habit names completed
  tasksDone: Record<string, string[]>; // date -> "Did you do it?" task keys ticked (see tasks.ts)
  weekPlan: WeekPlan;
  planEaten: PlanEaten;
  shopChecked: Record<string, string[]>; // week start (Monday) -> item keys bought
  shopExtras: Record<string, ShopExtra[]>; // week start -> extra manual items
  reminders: Reminders;
  customReminders: CustomReminder[];
  workouts: Workout[];
  barcodeCache: Record<string, ScannedProduct>;
  health: HealthSync;
};

export const DEFAULT_DATA: AppData = {
  version: 1,
  onboarded: false,
  profile: {
    units: 'imperial',
    sex: 'male',
    age: 33,
    heightCm: 178,
    startWeightKg: 90,
    goalWeightKg: 80,
    activity: 'light',
    weeklyLossKg: 0.5,
    calorieOverride: null,
    macroPct: { protein: 30, carbs: 40, fat: 30 },
    waterGoalMl: 2500,
    waterAuto: true,
    heavySweat: true,
    habits: ['No snacking after 8pm', 'Walk 30 min', 'Ate vegetables'],
  },
  entries: [],
  savedFoods: [],
  weighIns: [],
  water: {},
  habitsDone: {},
  tasksDone: {},
  weekPlan: {},
  planEaten: {},
  shopChecked: {},
  shopExtras: {},
  reminders: {
    meals: true,
    times: { breakfast: '07:30', lunch: '12:00', dinner: '18:00', snack: '15:00' },
    shopping: true,
    shopTodayTime: '11:00',
    shopTomorrowTime: '17:00',
    weighNag: true,
    weighStart: '07:00',
    weighEnd: '10:00',
    weighEvery: 10,
    water: true,
    waterStart: '09:00',
    waterEnd: '21:00',
    waterEvery: 120,
    workoutWater: true,
  },
  customReminders: [],
  workouts: [
    { id: 'soccer-sun', emoji: '⚽', name: 'Soccer', weekday: 0, time: '10:00', minutes: 60, met: 8, tracked: false },
    { id: 'soccer-thu', emoji: '⚽', name: 'Soccer', weekday: 4, time: '20:00', minutes: 60, met: 8, tracked: false },
  ],
  barcodeCache: {},
  health: { connected: false, avgActive7: null, todayActive: null, updatedAt: null },
};
