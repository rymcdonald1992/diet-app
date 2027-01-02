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
  recipe?: Recipe; // set for recipes: macros above are per serving
};

/** One ingredient of a recipe, with the nutrition for the amount used in the whole recipe. */
export type RecipeIngredient = Macros & {
  id: string;
  name: string;
  amount: string;
  match?: string; // food-database entry the nutrition came from (AI-scanned recipes)
  check?: boolean; // AI-scanned and worth double-checking (no database match, or numbers disagree)
};

export type Recipe = {
  servings: number; // how many servings the whole recipe makes
  ingredients: RecipeIngredient[];
  instructions: string; // one step per line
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
  /** How it was measured, e.g. "½ cup" (servings still drive the math). */
  amount?: string;
  savedFoodId?: string;
  /** A one-off (e.g. an AI meal-photo estimate): never offered again as a recent food. */
  oneOff?: boolean;
  /** Where it was from, when logged with Snap a meal / Fast food or eating out ('home' is left out). */
  out?: 'restaurant' | 'fast_food' | 'takeout';
  /** The AI said it's candy or a dessert (graded on the report card). */
  sweet?: boolean;
};

export type WeighIn = { date: string; kg: number; at?: number }; // at: when it was logged (ms)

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
  waterGoalMl: number; // daily water goal
  stepGoal: number; // daily steps goal
  proteinMinG: number; // protein target is at least this many grams a day
  habits: string[];
};

/** A weekly workout, e.g. Sunday soccer. Used for reminders and the checklist; its calories are NOT added to burn. */
export type Workout = {
  id: string;
  emoji: string;
  name: string;
  weekday: number; // 0 = Sunday … 6 = Saturday
  time: string; // "HH:MM" start
  minutes: number;
  met: number; // intensity (METs): no longer used
  tracked: boolean; // no longer used (burn comes from steps only)
};

export type PlanItem = Macros & {
  id: string;
  name: string;
  servings: number;
  /** How it was measured, e.g. "½ cup". */
  amount?: string;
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
  water: boolean; // water reminders until today's goal is hit
  waterTimes: string[]; // "HH:MM"; the daily goal is split evenly across these
  waterFollowUps: number; // extra nudges after each water reminder until that portion is logged
  waterFollowEvery: number; // minutes between follow-ups
  report: boolean; // evening "your report card is ready" alert
  bed: boolean; // bedtime routine: wind-down + bedtime alerts until "I'm in bed"
  bedTime: string; // "HH:MM" target bedtime (for the "I'm in bed" tap)
  sleepBy: string; // "HH:MM" fall asleep by this (Apple Health / watch sleep), for the report card
  bedWindDown: number; // minutes before bedtime for the wind-down alert (0 = off)
  bedFollowUps: number; // extra "still up?" alerts after bedtime, every 15 min
  reportTime: string; // "HH:MM"
  creatine: boolean; // creatine doses on the checklist, with a reminder before each
  creatineTimes: string[]; // "HH:MM" each 5 g dose is due by
  rx: boolean; // prescription every other weekday, on the checklist with reminders
  rxStart: string; // YYYY-MM-DD of the first dose (a weekday)
  rxTime: string; // "HH:MM" take it by
  todo: boolean; // tomorrow's to-do list: graded on the report card, with a reminder before it's due
  todoBy: string; // "HH:MM" the list should be emailed by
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
  steps: Record<string, number>; // date -> step count (from Apple Health)
  active: Record<string, number>; // date -> Apple's active kcal that day (today: so far)
  resting: Record<string, number>; // date -> Apple's Resting Energy for that whole day (shown for comparison only)
  sleep: Record<string, { asleep: string; minutes: number }>; // night (evening date) -> fell asleep at (ISO), minutes asleep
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
  /** Meals you chose to skip: date -> meals. No reminders for them, and they don't count against the report card. */
  mealsSkipped: Record<string, Meal[]>;
  shopChecked: Record<string, string[]>; // week start (Monday) -> item keys bought
  shopExtras: Record<string, ShopExtra[]>; // week start -> extra manual items
  shopAi?: Record<string, 'spice' | 'pantry' | 'buy'>; // item key -> how the AI sorted it (your own choice in shopPantry wins)
  shopPantry: Record<string, boolean>; // item key -> true: never on the list (pantry), false: always on it (overrides the built-in staples)
  reminders: Reminders;
  customReminders: CustomReminder[];
  workouts: Workout[];
  sports: SportsCal; // sports read from Apple Calendar
  wake: WakeAlarm; // wake-up alarm that repeats until you're up
  barcodeCache: Record<string, ScannedProduct>;
  health: HealthSync;
  bedLog: Record<string, string>; // night (evening date) -> ISO time you tapped "I'm in bed"
  locks: PhoneLocks;
  reps: Record<string, RepsDay>; // date -> daily reps proof (screenshots read by AI)
  lockPending?: LockPending; // easier lock settings waiting for tomorrow (see lockGuard.ts)
  lockNotice?: { at: number; text: string }; // last message from the lock guard, shown once
  program?: Program;
  programLog: Record<string, ProgramLog>;
  programDropDay7?: boolean; // 15: the 7th session of each week (abs & butt) is left out, so Day 6 goes straight to next week's Day 1. On unless false (abs are done daily)
  programDouble?: string; // YYYY-MM-DD you chose to do the next 15 session too, after finishing one that day
  programExtras?: string[]; // exercises you can swap in that aren't in the program
  programSwaps?: Record<string, Record<number, string>>; // "week-day" -> exercise index -> the exercise done instead
  forearms?: ProgramSlot; // the Forearms program, kept apart from the 15 (own log, drafts and swaps)
  abs?: { log: AbsSession[]; draft?: AbsDraft };
  bikeHiit?: { rounds: number; restS: number; warmup: boolean };
  bike4x4?: { hardW: number; warmup: boolean }; // Bike tab: 4x4 settings (hard watts)
  bikeWorkout?: 'rip' | '4x4' | 'kcal'; // Bike tab: the workout picked last
  bikeWorkoutOn?: string; // YYYY-MM-DD bikeWorkout was picked (a pick only overrides that day's planned workout)
  bikeDone?: Record<string, { type: string; minutes: number; source: string }>; // YYYY-MM-DD -> the ride in Apple Health that counts for the bike lock
  bikeToHealth?: boolean; // Bike tab: save finished rides to Apple Health (on unless false) // Bike tab: rip interval settings
  rides?: Ride[]; // Bike tab: saved rides, newest last (kept on the device that rode, e.g. the iPad)
  fifteenAlt?: Record<string, { type: string; minutes: number; kcal: number | null; source: string; at: number }>; // Hyrox / HIIT instead of the 15 (proof from Apple Health) // No BS 6-Pack Formula: completed sessions (start date is locks.absStart)
  programDraft?: Record<string, ProgramSet[][]>; // "week-day" -> sets typed so far, saved as you go (cleared at Done for today)
  extraSteps: Record<string, ExtraExercise[]>; // date -> exercise done without your watch, as estimated steps
  noSoccer?: boolean; // the old built-in soccer workouts have been removed // "week-day" -> when you did that session
  todo: Record<string, TodoDay>; // the day the list is FOR -> its items (written the evening before)
  todoEmail: string; // where the list is emailed
  workSite: string; // the one website the Work tab opens (https://…), '' = not set
  // Budget (kept apart from the diet data; see budget.ts)
  budget_transactions: BudgetTxn[];
  budget_uploads: Record<string, BudgetUpload>; // Toronto date -> that day's upload
  budget_settings: BudgetSettings;
  budget_accounts: BudgetAccount[];
  budget_rules: BudgetRule[];
  budgetLourdesBack?: boolean; // one-time: Lourdes transactions sent back to review for the rental scopes
  budgetIncomeSplit?: boolean; // one-time: the old "Income" category split into Business/Personal income
  budgetIncomeSet?: boolean; // one-time: deposits already waiting for review got their income default
  weighEvery30?: boolean; // one-time switch of weigh-in reminders to every 30 min (done)
  bed930?: boolean; // one-time move of the bedtime lock to start at 9:30 PM (done)
  wakeSunOff?: boolean;
  wakeSatOff?: boolean; // one-time: Saturday added to the wake alarm's days off // one-time: no wake-up alarm on Sunday mornings (done)
  bannedChangedAt?: number; // last change to Never allowed (removals only within 15 minutes of it)
  forearmsHide?: boolean; // one-time: Forearms hidden (asked for Dec 31; done)
  bedFriSat?: boolean; // one-time: bedtime lock off on Friday and Saturday nights (done)
  todo915?: boolean; // one-time move of the to-do list deadline to 9:15 PM, before the bedtime lock (done)
  workSiteUsed?: boolean; // a site has been set before: from then on a new one waits until tomorrow
};

/** Settings that would make the phone locks easier. They wait until `from` (tomorrow) before applying. */
export type ProgramExercise = { name: string; detail: string; url?: string }; // url: a how-to video // detail: sets, reps, time, rest… as the program says
export type ProgramDay = { week: number; day: number; title: string; exercises: ProgramExercise[] };
/** A second program with everything the 15 keeps for itself (the 15's live in AppData's program* fields). */
export type ProgramSlot = {
  program?: Program;
  log: Record<string, ProgramLog>;
  double?: string;
  extras?: string[];
  swaps?: Record<string, Record<number, string>>;
  draft?: Record<string, ProgramSet[][]>;
};

/** A workout program read from your own screenshots; stored only on this phone. */
export type Program = { name: string; days: ProgramDay[]; notes: string; startedOn: string };
export type ProgramSet = { w: string; r: string }; // weight (your units) and reps, as typed
/** weights/reps: per exercise (the first set, kept for older versions); sets: per exercise, every set. */
export type ProgramLog = { date: string; weights: string[]; reps?: string[]; sets?: ProgramSet[][]; skipped?: boolean }; // skipped: passed over with "Skip to the next day" (15 only, once a week)

export type ExtraExercise = { id: string; text: string; name: string; minutes: number; steps: number; at: number };

export type TodoItem = { id: string; text: string; done: boolean };
export type TodoDay = { items: TodoItem[]; sentAt?: number }; // sentAt: when you tapped Email it

export type LockPending = {
  from: string; // YYYY-MM-DD
  locks?: Partial<PhoneLocks>;
  weighStart?: string;
  weighEnd?: string;
  waterTimes?: string[];
  creatineTimes?: string[];
  rxTime?: string;
  rxStart?: string;
  rxOff?: boolean;
  waterGoalMl?: number;
  allowedSelection?: string; // Screen Time picker selections (opaque tokens)
  lockedSelection?: string;
  bannedSelection?: string; // Never allowed apps, after removing some (waits a day)
  workSite?: string;
};

/** Screen Time locks: apps stay locked from a deadline until the task is logged (see locks.ts). */
/** Wake-up alarm: rings at time, then every few minutes for an hour, until today's weigh-in or steps >= steps. */
export type WakeAlarm = {
  on: boolean;
  allowed: boolean; // you've allowed My Diet to set alarms
  time: string; // "HH:MM"
  steps: number;
  offDays?: number[]; // mornings with no alarm (0 = Sunday … 6 = Saturday)
  holidaysOff?: boolean; // no alarm on Ontario holidays (default on)
  ids: Record<string, string[]>; // "YYYY-MM-DD@HH:MM" -> scheduled alarm ids
  morning?: { date: string; from: string; steps: number }; // steps since `from` (30 min before the alarm) on `date`
  photos?: { date: string; steps: number; hash: string }[]; // watch step photos (last 10 days), so the same one can't be reused
};

/** Apple Calendar sports: every event in calendarId (optionally only titles containing one of words) is a sport that day. */
export type SportsCal = {
  calendarId: string;
  calendarName: string;
  words: string; // comma-separated; empty = every event in the calendar
  days: Record<string, string[]>; // YYYY-MM-DD -> event titles
  syncedAt: number;
  noneWeeks: string[]; // Mondays of weeks you said have no sports
};

export type PhoneLocks = {
  enabled: boolean;
  mode: 'all' | 'chosen'; // lock every app except the allowed ones, or only the apps you picked
  water: boolean; // lock at each water reminder time (+ grace) until that portion is logged
  waterGraceMin: number;
  weigh: boolean; // lock at the end of the weigh-in window until today's weight is logged
  repsMorning: boolean; // lock from the start of the weigh-in window until today's reps screenshot is in
  repsEvening: boolean; // lock from repsEveningTime until a screenshot shows today's reps finished
  repsEveningTime: string;
  creatine: boolean; // lock at each creatine time until that dose is ticked off
  rx: boolean; // lock at the prescription time on prescription days until it's ticked off
  budget: boolean; // lock at 6:30 pm (and the morning after a missed day) until today's budget screenshots are uploaded
  forearms?: boolean; // lock at forearmsTime on forearmsDays until that day's Forearms session is done
  forearmsTime?: string;
  forearmsDays?: number[]; // 0 = Sunday … 6 = Saturday
  forearmsHidden?: boolean; // Forearms tab hidden: no tab, no lock, no report card line
  bike?: boolean; // bike days (Tue, Fri, Sun): lock at bikeTime until a ride of 10+ minutes is in Apple Health
  bikeTime?: string; // HH:MM, default 16:30
  bikeFrom?: string; // YYYY-MM-DD the bike lock starts
  abs?: boolean; // abs program: 12 pm on trigger days, 5 pm on foundational days, until that day's session is logged
  absStart?: string; // week 1 of the abs program (a Wednesday by default)
  fifteen: boolean; // lock until today's 15-minute workout is done (needs a program loaded)
  fifteenEarly: string; // "HH:MM" on the early days
  fifteenEarlyDays: number[]; // weekdays (0 = Sunday) that use the early time
  fifteenLate: string; // "HH:MM" on the other days
  fifteenFrom: string; // YYYY-MM-DD the lock starts
  sportsWeek?: boolean; // Mondays at sportsWeekTime: lock until this week's sports are in your calendar (or you say there are none)
  sportsWeekTime?: string;
  walk?: boolean; // on days with no sport planned: lock from walkTime until today's steps reach walkSteps
  walkTime?: string;
  walkSteps?: number;
  bedtime: boolean; // lock everything from bedStart until bedEnd (overnight), nothing unlocks it early
  bedStart: string;
  bedEnd: string;
  bedOffNights?: number[]; // evenings (0 = Sunday … 6 = Saturday) the bedtime lock is off, e.g. [6] for Saturday night
};

/** One exercise as read from a daily reps screenshot. target is 0 when the screenshot doesn't show one. */
export type RepsExercise = { name: string; done: number; target: number };
/** What the AI read from one screenshot. */
export type RepsRead = { at: string; exercises: RepsExercise[]; allDone: boolean; summary: string; hash: string };
export type RepsDay = { morning?: RepsRead; finished?: RepsRead; lastCheck?: RepsRead };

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
    waterGoalMl: 3785, // 1 US gallon
    stepGoal: 12000,
    proteinMinG: 150,
    habits: ['No snacking after 8pm', 'Walk 30 min'],
  },
  entries: [],
  savedFoods: [],
  weighIns: [],
  water: {},
  habitsDone: {},
  tasksDone: {},
  weekPlan: {},
  planEaten: {},
  mealsSkipped: {},
  shopChecked: {},
  shopExtras: {},
  shopPantry: {},
  workSite: '',
  budget_transactions: [],
  budget_uploads: {},
  budget_settings: { budgets: {}, categories: [] },
  budget_accounts: [],
  budget_rules: [],
  todo: {},
  programLog: {},
  programExtras: ['EZ curl skull crusher'],
  extraSteps: {},
  todoEmail: '',
  reminders: {
    meals: true,
    times: { breakfast: '07:30', lunch: '12:00', dinner: '18:00', snack: '15:00' },
    shopping: true,
    shopTodayTime: '11:00',
    shopTomorrowTime: '17:00',
    weighNag: true,
    weighStart: '07:00',
    weighEnd: '10:00',
    weighEvery: 30,
    water: true,
    waterTimes: ['08:00', '11:00', '14:00', '17:00', '20:00'],
    creatine: true,
    creatineTimes: ['10:00', '19:00'],
    todo: true,
    todoBy: '21:15',
    rx: true,
    rxStart: '2026-12-28',
    rxTime: '13:00',
    waterFollowUps: 3,
    waterFollowEvery: 15,
    report: true,
    bed: true,
    bedTime: '22:30',
    sleepBy: '23:00',
    bedWindDown: 30,
    bedFollowUps: 3,
    reportTime: '21:30',
  },
  customReminders: [],
  sports: { calendarId: '', calendarName: '', words: '', days: {}, syncedAt: 0, noneWeeks: [] },
  wake: { on: false, allowed: false, time: '07:00', steps: 300, ids: {} },
  workouts: [
  ],
  barcodeCache: {},
  health: { connected: false, avgActive7: null, todayActive: null, updatedAt: null, steps: {}, active: {}, resting: {}, sleep: {} },
  bedLog: {},
  locks: { enabled: false, mode: 'all', water: true, waterGraceMin: 30, weigh: false, repsMorning: true, repsEvening: true, repsEveningTime: '17:00', creatine: true, rx: true, budget: true, fifteen: true, fifteenEarly: '16:30', fifteenEarlyDays: [1, 4, 5], fifteenLate: '18:00', fifteenFrom: '2026-12-25', forearms: true, forearmsTime: '17:00', forearmsDays: [0, 2, 4], bike: true, bikeTime: '16:30', bikeFrom: '', abs: true, absStart: '', sportsWeek: true, sportsWeekTime: '08:00', walk: true, walkTime: '14:00', walkSteps: 5000, bedtime: true, bedStart: '21:30', bedEnd: '06:00' },
  reps: {},
};

// ---------- Budget ----------
export type BudgetCard = 'Amex' | 'RBC' | 'Wealthsimple' | 'Other';
export type BudgetTxn = {
  id: string;
  date: string; // YYYY-MM-DD
  merchant: string;
  amount: number; // dollars: positive = purchase/fee/interest, negative = payment/refund/credit
  card: BudgetCard;
  account: string; // BudgetAccount id
  category: string;
  pending: boolean;
  reviewed?: boolean; // accepted on the Budget tab (new uploads start unreviewed)
  scope?: BudgetScope; // personal, business or a rental; must be set before it can be accepted
  created_at: string; // ISO time
};
export type BudgetUpload = { ymd: string; uploaded_at: string; files: number; added: number; accounts?: string[] };
export type BudgetAccount = {
  id: string;
  name: string;
  card: BudgetCard;
  added?: string; // YYYY-MM-DD it was added: due every day from then
  scope?: BudgetScope; // new transactions start as this (unset = choose each time)
  moneyIn?: BudgetScope | 'none'; // money coming in is business/personal income, or not income (unset: RBC bank = business)
  kind?: 'credit' | 'bank'; // credit card: purchases raise the balance; bank account: they lower it
  opening?: { date: string; balance: number }; // balance at the end of `date`; later transactions are added to it
  lastCheck?: BalanceCheck;
};
/** The balance the app showed vs what the saved transactions add up to. */
export type BalanceCheck = { at: string; read: number; expected: number; expectedPosted: number };
/** Transactions whose merchant contains `match` (letters and digits only, any case) get `category`. */
export type BudgetRule = { id: string; match: string; category: string; scope?: BudgetScope };
export type BudgetScope = 'personal' | 'business' | 'lourdes' | 'newstreet'; // the two rentals
// categories = your own, added to the built-in list; order = the full list once you've edited it (without Payment)
export type BudgetSettings = { budgets: Record<string, number>; businessBudgets?: Record<string, number>; scopeBudgets?: Partial<Record<BudgetScope, Record<string, number>>>; categories: string[]; order?: string[] }; // budgets = personal; scopeBudgets = rentals

/** Abs program sessions. f1/f2 are the foundational workouts, trigger the short circuit. */
export type AbsKind = 'f1' | 'f2' | 'trigger';
export type AbsSession = {
  id: string;
  date: string;
  kind: AbsKind;
  phase: 1 | 2;
  week: number; // 1-6 in the cycle
  sets?: Record<string, string[]>; // foundational: exercise name -> reps (or seconds) per set
  exercises?: string[]; // trigger: the 3 done
  rounds?: number; // trigger: 1-3
  at: number;
};
/** Foundational sets typed so far today (saved as you type). */
export type AbsDraft = { date: string; kind: AbsKind; sets: Record<string, string[]> };

// ---------- Bike ----------
/** A saved bike ride. trace is one sample a second (for charts and, later, a ghost to race). */
export type Ride = {
  id: string;
  date: string; // YYYY-MM-DD it started
  startedAt: number;
  endedAt: number;
  movingS: number; // seconds pedalling
  distanceM: number;
  kcal: number | null; // from power (null if the bike sent none)
  avgPowerW: number | null;
  maxPowerW: number | null;
  avgCadenceRpm: number | null;
  avgSpeedKmh: number | null;
  device?: string;
  trace?: { p: number[]; c: number[]; s: number[]; r: number[] }; // per second: watts, rpm, km/h x10, resistance
  health?: 'saved' | 'duplicate' | 'failed' | 'off'; // what happened when the ride was saved to Apple Health
  hiit?: { kind?: 'rip' | '4x4' | 'kcal'; rounds: number; restS: number; rips: { round: number; avgW: number | null; peakW: number | null; avgRpm: number | null; onTarget?: number | null }[]; kcal?: number; secs?: number }; // workout done in this ride (secs: how long it took)
};
