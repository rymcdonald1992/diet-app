// AI via the Claude API: a recipe photo → ingredients, servings and steps; a nutrition label → macros;
// a meal photo, screenshot or description → itemized calorie estimate, refined by follow-up questions.
// The user's own API key is kept in the phone's secure storage (Keychain) and sent only to Anthropic.
import type AnthropicT from '@anthropic-ai/sdk';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { uid } from './calc';
import { DbFood, forGrams, searchFoods } from './foodDb';
import { OZ_G, portionFor, tbspGrams, unitGrams } from './portions';
import { RecipeIngredient } from './types';

const KEY_NAME = 'anthropic-api-key';
const MODEL = 'claude-opus-5-5';

// ---------- API key ----------
// SecureStore has no web implementation (web is only used for the preview), so fall back there.
export async function getApiKey(): Promise<string | null> {
  return Platform.OS === 'web' ? AsyncStorage.getItem(KEY_NAME) : SecureStore.getItemAsync(KEY_NAME);
}
export async function setApiKey(key: string): Promise<void> {
  if (Platform.OS === 'web') await AsyncStorage.setItem(KEY_NAME, key);
  else await SecureStore.setItemAsync(KEY_NAME, key);
}
export async function clearApiKey(): Promise<void> {
  if (Platform.OS === 'web') await AsyncStorage.removeItem(KEY_NAME);
  else await SecureStore.deleteItemAsync(KEY_NAME);
}

// ---------- Photo ----------
/** Take or pick a photo and return it as a resized JPEG in base64 (null if cancelled). */
export type ProgramFile = { kind: 'pdf' | 'image'; data: string; name: string };

/** Pick program files from Files / iCloud Drive: PDFs or images, several at once. */
export async function pickProgramFiles(): Promise<ProgramFile[]> {
  const DocumentPicker = await import('expo-document-picker');
  const { File } = await import('expo-file-system');
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: true });
  if (res.canceled || !res.assets?.length) return [];
  const out: ProgramFile[] = [];
  let bytes = 0;
  for (const a of res.assets) {
    const pdf = a.mimeType === 'application/pdf' || /\.pdf$/i.test(a.name);
    bytes += a.size ?? 0;
    if (bytes > 25 * 1024 * 1024) throw new ScanError('Those files are too big to read at once (25 MB max). Pick fewer, or split the PDF.');
    if (pdf) {
      out.push({ kind: 'pdf', data: await new File(a.uri).base64(), name: a.name });
    } else {
      const full = await ImageManipulator.manipulate(a.uri).renderAsync();
      const ctx = ImageManipulator.manipulate(a.uri);
      if (Math.max(full.width, full.height) > 1568) ctx.resize(full.width >= full.height ? { width: 1568 } : { height: 1568 });
      const saved = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
      if (saved.base64) out.push({ kind: 'image', data: saved.base64, name: a.name });
    }
  }
  return out;
}

/** Pick several screenshots at once (e.g. a program's pages), each shrunk for Claude. */
export async function pickPhotos(max = 8): Promise<string[]> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: max, orderedSelection: true });
  if (res.canceled || !res.assets?.length) return [];
  const out: string[] = [];
  for (const a of res.assets.slice(0, max)) {
    const long = Math.max(a.width || 0, a.height || 0);
    const ctx = ImageManipulator.manipulate(a.uri);
    if (long > 1568) ctx.resize(a.width >= a.height ? { width: 1568 } : { height: 1568 });
    const img = await ctx.renderAsync();
    const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
    if (saved.base64) out.push(saved.base64);
  }
  return out;
}

export async function pickRecipePhoto(source: 'camera' | 'library'): Promise<string | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Camera access is off. Turn it on in Settings → My Diet RM → Camera.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  // Claude reads images best up to ~1568 px on the long side; smaller also means a faster upload.
  const long = Math.max(a.width || 0, a.height || 0);
  const ctx = ImageManipulator.manipulate(a.uri);
  if (long > 1568) ctx.resize(a.width >= a.height ? { width: 1568 } : { height: 1568 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  if (!out.base64) throw new Error("Couldn't read that photo.");
  return out.base64;
}

// ---------- Claude ----------
const UNITS = ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'tbsp', 'tsp', 'cup', 'piece', 'pinch', 'to_taste'] as const;
type Unit = (typeof UNITS)[number];

type ScannedIngredient = {
  text: string;
  name: string;
  quantity: number;
  unit: Unit;
  search: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};
type Scanned = { is_recipe: boolean; name: string; servings: number; ingredients: ScannedIngredient[]; instructions: string[] };

const num = { type: 'number' } as const;
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_recipe', 'name', 'servings', 'ingredients', 'instructions'],
  properties: {
    is_recipe: { type: 'boolean' },
    name: { type: 'string' },
    servings: { type: 'integer' },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'name', 'quantity', 'unit', 'search', 'grams', 'calories', 'protein', 'carbs', 'fat'],
        properties: {
          text: { type: 'string' },
          name: { type: 'string' },
          quantity: num,
          unit: { type: 'string', enum: [...UNITS] },
          search: { type: 'string' },
          grams: num,
          calories: num,
          protein: num,
          carbs: num,
          fat: num,
        },
      },
    },
    instructions: { type: 'array', items: { type: 'string' } },
  },
};

const PROMPT = `This photo shows a recipe: a cookbook page, a screenshot, or a handwritten card. Read it and fill in the schema.

For each ingredient:
- text: the line exactly as written.
- name: a short plain grocery name, e.g. "olive oil", "ground beef", "red onion".
- quantity and unit: the amount for the whole recipe. Write fractions as decimals (1½ → 1.5). Use "piece" for things counted (2 eggs, 1 onion, 3 cloves garlic). "A pinch" is unit pinch; "salt to taste" is unit to_taste with quantity 0. Convert units the recipe uses that are not in the list to the closest one.
- search: a search term for a USDA-style food database, naming the food in the form it goes into the recipe, e.g. "oil olive", "beef ground 85% raw", "beans kidney canned", "egg whole raw", "onions raw", "garlic raw", "rice white long-grain raw". Plain words only.
- grams: your best estimate of what that amount weighs.
- calories, protein, carbs, fat: your best estimate for that amount (grams of each macro).

servings: how many servings the recipe makes; if it doesn't say, estimate from the amounts.
instructions: one step per item, in order, without step numbers. Keep the recipe's own wording, lightly shortened.

If the photo is not a recipe, set is_recipe to false and leave the other fields empty or 0.`;

export class ScanError extends Error {}

type Msg = AnthropicT.Beta.Messages.BetaMessageParam;
const photoTurn = (base64Jpeg: string, prompt: string): Msg => ({
  role: 'user',
  content: [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64Jpeg } },
    { type: 'text', text: prompt },
  ],
});

/** Send a photo and a prompt to Claude and get back JSON matching the schema. */
async function askClaude<T>(base64Jpeg: string, prompt: string, schema: object): Promise<T> {
  return askClaudeMessages<T>([photoTurn(base64Jpeg, prompt)], schema, 'low');
}

/** The conversation form: lets a follow-up turn refine an earlier answer. */
async function askClaudeMessages<T>(messages: Msg[], schema: object, effort: 'low' | 'medium' | 'high'): Promise<T> {
  const apiKey = await getApiKey();
  if (!apiKey) throw new ScanError('Add your Claude API key on the Me tab first (🤖 AI scanning).');
  // Loaded only when scanning, so nothing in the SDK can affect app start-up.
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // dangerouslyAllowBrowser: only matters for the web preview; on the phone the key never leaves the app except to Anthropic.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: 120_000, maxRetries: 1 });
  let res: AnthropicT.Beta.Messages.BetaMessage;
  try {
    res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // if Opus declines (e.g. a false-positive safety flag), the API retries on a fallback model
      output_config: { effort, format: { type: 'json_schema', schema: schema as { [k: string]: unknown } } },
      messages,
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ScanError('Your API key was not accepted. Check it on the Me tab.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new ScanError('This API key is not allowed to use Claude. Check it in the Claude Console.');
    if (e instanceof Anthropic.RateLimitError) throw new ScanError('Too many requests right now. Try again in a minute.');
    if (e instanceof Anthropic.BadRequestError)
      throw new ScanError(/credit/i.test(e.message) ? 'Your Claude Console credit has run out. Add credit at console.anthropic.com.' : `Claude couldn't read that: ${e.message}`);
    if (e instanceof Anthropic.APIConnectionError) throw new ScanError('No connection to Claude. Check your internet and try again.');
    if (e instanceof Anthropic.APIError) throw new ScanError(`Claude had a problem (${e.status}). Try again.`);
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new ScanError("Claude wouldn't read that photo. Try another one.");
  if (res.stop_reason === 'max_tokens') throw new ScanError('That was too long to read in one go.');
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ScanError("Couldn't understand Claude's answer. Try again.");
  }
}

export async function scanRecipe(base64Jpeg: string): Promise<Scanned> {
  const out = await askClaude<Scanned>(base64Jpeg, PROMPT, SCHEMA);
  if (!out.is_recipe) throw new ScanError("That doesn't look like a recipe. Try a clearer photo of the ingredients and steps.");
  return out;
}

// ---------- Nutrition labels ----------
export type ScannedLabel = { name: string; serving: string; calories: number; protein: number; carbs: number; fat: number };

const LABEL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_label', 'name', 'serving', 'calories', 'protein', 'carbs', 'fat'],
  properties: { is_label: { type: 'boolean' }, name: { type: 'string' }, serving: { type: 'string' }, calories: num, protein: num, carbs: num, fat: num },
};

const LABEL_PROMPT = `This image shows nutrition information for a food. It may be a package's Nutrition Facts label (Canadian, US or another country's format, in English or French), or a screenshot or photo of nutrition numbers from anywhere else: a table in a chat or app, a website, a recipe's nutrition section, a menu, or handwritten notes. Any of these count.

Fill in the schema for ONE serving:
- On a package label, use the serving the label defines.
- In a table that lists several amounts (e.g. 100 g, 200 g, 1 lb), use the row marked as mine or as the portion (e.g. "200 g (your 4 tacos)"); if none is marked, use the 100 g row, else the first row.
- serving: the amount, as written, with its weight when known, e.g. "2/3 cup (55 g)", "1 bar (40 g)", "200 g".
- calories: Calories / Energy in kcal (if only kJ is shown, divide by 4.184).
- protein, carbs, fat: grams for that serving. carbs means total carbohydrate; fat means total fat. If a value isn't shown and the food clearly has none (e.g. carbs in plain meat), use 0.
- name: the food's name, with brand if visible (e.g. "Oikos Pro Greek yogurt, vanilla", "96/4 lean ground turkey, raw"), otherwise "".

Set is_label to false only if the image shows no calorie or macro numbers for any food; then set the rest to "" or 0.`;

export async function scanLabel(base64Jpeg: string): Promise<ScannedLabel> {
  const out = await askClaude<ScannedLabel & { is_label: boolean }>(base64Jpeg, LABEL_PROMPT, LABEL_SCHEMA);
  if (!out.is_label) throw new ScanError("Couldn't find any nutrition numbers in that image. Try a close-up of the label, or a screenshot that shows the calories and macros.");
  const r1 = (x: number) => Math.round((x || 0) * 10) / 10;
  return { name: out.name.trim(), serving: out.serving.trim(), calories: Math.round(out.calories || 0), protein: r1(out.protein), carbs: r1(out.carbs), fat: r1(out.fat) };
}

// ---------- Daily reps screenshots ----------
export type ScannedReps = {
  is_reps_screen: boolean;
  shown_date: string; // YYYY-MM-DD if the screenshot shows a date, else ""
  exercises: { name: string; done: number; target: number }[];
  all_done: boolean;
  summary: string;
};

const REPS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_reps_screen', 'shown_date', 'exercises', 'all_done', 'summary'],
  properties: {
    is_reps_screen: { type: 'boolean' },
    shown_date: { type: 'string' },
    exercises: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'done', 'target'],
        properties: { name: { type: 'string' }, done: num, target: num },
      },
    },
    all_done: { type: 'boolean' },
    summary: { type: 'string' },
  },
};

const repsPrompt = (todayIso: string) => `This is a screenshot from a workout or daily-reps tracking app (for example a list of exercises like push-ups, squats or pull-ups with reps done and a daily goal). Today is ${todayIso}.

Fill in the schema:
- is_reps_screen: true if it shows daily exercise reps or a workout's exercises (planned or finished). False for anything else (a meal, a chat, a home screen, a blank or unrelated screen).
- shown_date: the date the screen is for, as YYYY-MM-DD, only if the screenshot shows one (e.g. "Today", "Mon Dec 21", a calendar with a day selected: "Today" means ${todayIso}). Otherwise "".
- exercises: each exercise shown, with done = reps (or seconds/minutes for timed ones) completed so far and target = the daily goal for it. If no goal is shown, target = 0. If an exercise is ticked or marked complete without numbers, set done = target = 1.
- all_done: true only if the screen clearly shows today's reps are finished: every exercise with a goal has done >= target, or the app says the day or workout is complete (a checkmark, "Completed", "Done", a full ring). False if anything is left or you can't tell.
- summary: one short line, e.g. "Push-ups 100/100, squats 80/150" or "All 4 exercises complete".`;

export async function scanReps(base64Jpeg: string, todayIso: string): Promise<ScannedReps> {
  const out = await askClaude<ScannedReps>(base64Jpeg, repsPrompt(todayIso), REPS_SCHEMA);
  if (!out.is_reps_screen) throw new ScanError("That doesn't look like your daily reps. Take a screenshot of today's reps in Strengthside and try again.");
  return out;
}

/** A short fingerprint of an image, so the same screenshot can't be used twice. */
export function imageHash(base64: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(base64.length / 4000));
  for (let i = 0; i < base64.length; i += step) h = Math.imul(h ^ base64.charCodeAt(i), 16777619);
  return `${base64.length}:${(h >>> 0).toString(36)}`;
}

// ---------- Watch steps photo (stops the wake-up alarm) ----------
export type ScannedWatch = { is_watch_steps: boolean; steps: number; shown_time: string };
const WATCH_SCHEMA = {
  type: 'object',
  properties: { is_watch_steps: { type: 'boolean' }, steps: { type: 'integer' }, shown_time: { type: 'string' } },
  required: ['is_watch_steps', 'steps', 'shown_time'],
  additionalProperties: false,
};
const watchPrompt = `This is a photo the user just took of their Apple Watch (or iPhone) to prove today's step count. Return JSON:
- is_watch_steps: true only if it is a photo of a watch or phone screen showing a step count (Activity, Fitness, Pedometer app, a complication). False for anything else, including a screenshot of a photo or a picture of a picture.
- steps: today's step count shown, as a whole number (0 if not shown).
- shown_time: the clock time shown on the screen as HH:MM in 24-hour time, if one is visible; otherwise "".`;

export async function scanWatchSteps(base64Jpeg: string): Promise<ScannedWatch> {
  const out = await askClaude<ScannedWatch>(base64Jpeg, watchPrompt, WATCH_SCHEMA);
  if (!out.is_watch_steps || !(out.steps > 0)) throw new ScanError("Couldn't see a step count. Take a photo of your watch showing today's steps (Activity or a steps complication).");
  return out;
}

// ---------- Workout program ----------
export type ScannedProgram = {
  is_program: boolean;
  name: string;
  notes: string;
  days: { week: number; day: number; title: string; exercises: { name: string; detail: string }[] }[];
};
const PROGRAM_SCHEMA = {
  type: 'object',
  properties: {
    is_program: { type: 'boolean' },
    name: { type: 'string' },
    notes: { type: 'string' },
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          week: { type: 'integer' },
          day: { type: 'integer' },
          title: { type: 'string' },
          exercises: {
            type: 'array',
            items: {
              type: 'object',
              properties: { name: { type: 'string' }, detail: { type: 'string' } },
              required: ['name', 'detail'],
              additionalProperties: false,
            },
          },
        },
        required: ['week', 'day', 'title', 'exercises'],
        additionalProperties: false,
      },
    },
  },
  required: ['is_program', 'name', 'notes', 'days'],
  additionalProperties: false,
};
const PROGRAM_PROMPT = `These are pages of the user's own workout program (PDF files, screenshots or photos, in order). Read every workout session on them.
- days: one entry per session, with its week number and day number within that week as the program numbers them (day 1 = the first session of that week). If the program repeats the same week, write out each week it covers.
- title: the session's name if it has one (e.g. "Day 3 - Upper"), otherwise "".
- exercises: in order. detail = everything the program says to do for it, short: sets × reps or time, load or effort, tempo, rest (e.g. "3 × 12, 60 s rest" or "5 min EMOM, 8 reps").
- notes: one or two lines of general instructions that apply to every session (warm-up, how to progress), or "".
- name: the program's name, or "My program".
- is_program: false if these pages don't contain workout sessions.
Only include what's on the pages; don't invent sessions.`;

/** Read a workout program from its pages: screenshots (JPEG base64) and/or PDF files. */
export async function scanProgram(pages: (string | ProgramFile)[]): Promise<ScannedProgram> {
  const blocks = pages.map((p) => {
    const f = typeof p === 'string' ? { kind: 'image' as const, data: p } : p;
    return f.kind === 'pdf'
      ? { type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data: f.data } }
      : { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: f.data } };
  });
  const msg: Msg = { role: 'user', content: [...blocks, { type: 'text', text: PROGRAM_PROMPT }] };
  const out = await askClaudeMessages<ScannedProgram>([msg], PROGRAM_SCHEMA, 'medium');
  if (!out.is_program || !out.days.length) throw new ScanError('No workouts found on those pages. Try clearer screenshots of the program’s sessions.');
  return out;
}

// ---------- Exercise without your watch ----------
const EXERCISE_SCHEMA = {
  type: 'object',
  properties: {
    is_exercise: { type: 'boolean' },
    name: { type: 'string' },
    minutes: { type: 'number' },
    kind: { type: 'string', enum: ['on_feet', 'not_steps'] },
    steps_per_minute: { type: 'number' },
    met: { type: 'number' },
    active_fraction: { type: 'number' },
  },
  required: ['is_exercise', 'name', 'minutes', 'kind', 'steps_per_minute', 'met', 'active_fraction'],
  additionalProperties: false,
};

// The app counts steps as 0.0004 kcal per kg per step above resting. An activity at MET m for h hours burns about
// (m − 1) × kg × h kcal above resting, so it's worth (m − 1) × h / 0.0004 = (m − 1) × h × 2,500 steps, whatever you weigh.
export const STEPS_PER_NET_MET_HOUR = 2500;

/** Steps for an estimate: real steps for on-your-feet activities, a calorie-equal number of steps for the rest. */
export function exerciseSteps(e: { minutes: number; kind: 'on_feet' | 'not_steps'; steps_per_minute: number; met: number; active_fraction: number }): number {
  const minutes = Math.max(1, Math.min(600, e.minutes));
  const steps =
    e.kind === 'on_feet'
      ? minutes * Math.max(0, Math.min(140, e.steps_per_minute))
      : (Math.max(1, Math.min(12, e.met)) - 1) * ((minutes * Math.max(0.1, Math.min(1, e.active_fraction))) / 60) * STEPS_PER_NET_MET_HOUR;
  return Math.round(steps / 100) * 100;
}

/** Estimate exercise you did without your watch as steps, on the low side. */
export async function estimateExerciseSteps(text: string): Promise<{ name: string; minutes: number; steps: number }> {
  const prompt = `The user did this without their watch, so no steps were counted: "${text}"
Estimate it as STEPS for a step-based calorie tracker. The user wants it on the LOW side: when unsure, go lower.

Pick a kind:
- "on_feet": anything done on your feet (sports, walking, hiking, dancing, yard work). Estimate the steps a watch would really have counted, AVERAGED OVER THE WHOLE SESSION including breaks, rests between points or games, standing and waiting. Real averages over a whole session (use the low end): pickleball 45–55 per minute (2 hours ≈ 6,000–6,500), doubles tennis 45–55, singles tennis 60–75, golf walking the course 50–60, recreational basketball 60–80, recreational soccer 70–90, easy walk 90–100, brisk walk 105–115, hiking 80–100, running 140+ (but cap at 140). Set met and active_fraction to 0.
- "not_steps": exercise with few or no steps (rowing machine, ski erg, cycling, swimming, weights, yoga, elliptical). Give its MET from the Compendium of Physical Activities at the LOWER end for the effort described ("moderate" if not given), and active_fraction = the share of the session actually working, not resting between sets (weights ~0.4, circuits ~0.6, steady cardio ~0.9). Set steps_per_minute to 0.

Also return name (short, e.g. "Pickleball"), minutes (total session length; if not given, a typical length), and is_exercise (false if this isn't physical activity).`;
  const out = await askClaudeMessages<{ is_exercise: boolean; name: string; minutes: number; kind: 'on_feet' | 'not_steps'; steps_per_minute: number; met: number; active_fraction: number }>(
    [{ role: 'user', content: prompt }],
    EXERCISE_SCHEMA,
    'medium',
  );
  if (!out.is_exercise) throw new ScanError('That doesn’t sound like exercise. Say what you did and for how long, e.g. “2 hours pickleball”.');
  return { name: out.name, minutes: Math.max(1, Math.min(600, out.minutes)), steps: exerciseSteps(out) };
}

// ---------- Budget screenshots ----------
export type BudgetShot = { uri: string; width: number; height: number };

/** Pick one or more transaction-list screenshots (not read yet: see readBudgetShot). */
export async function pickBudgetShots(max = 50): Promise<BudgetShot[]> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: max, orderedSelection: true });
  if (res.canceled || !res.assets?.length) return [];
  return res.assets.slice(0, max).map((a) => ({ uri: a.uri, width: a.width || 0, height: a.height || 0 }));
}

/** Shrink a screenshot so its longest side is at most 2000 px. Returns base64 JPEG; the temporary file is deleted. */
async function shrinkBudgetShot(a: BudgetShot): Promise<string> {
  const ctx = ImageManipulator.manipulate(a.uri);
  if (Math.max(a.width, a.height) > 2000) ctx.resize(a.width >= a.height ? { width: 2000 } : { height: 2000 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  try {
    const { File } = await import('expo-file-system');
    new File(out.uri).delete();
  } catch {}
  if (!out.base64) throw new ScanError("Couldn't read that screenshot.");
  return out.base64;
}

const budgetPrompt = (todayIso: string, cats: string[], account: { name: string; card: string; kind?: string }) =>
  `You are reading a screenshot of a credit card or banking app's transaction list. Today's date is ${todayIso} (Toronto). Return ONLY a JSON array, with no other text. One object per transaction visible in the image: {"date":"YYYY-MM-DD","merchant":"clean merchant name","amount":number,"card":"Amex"|"RBC"|"Wealthsimple"|"Other","category":string,"pending":boolean}. amount is in dollars: positive for purchases, fees and interest; negative for payments to the card, refunds and credits. card: judge from the app's branding and layout; use "Other" if unsure. category is one of: [${cats.join(', ')}]. Use "Payment" only for payments made to the card. Resolve "Today", "Yesterday", weekday names and dates without a year to the most recent matching date on or before today. Skip balances, totals, section headers and anything that is not a single transaction. If the image is not a transaction list, return [].

This screenshot is from the user's "${account.name}" account (${account.card}${account.kind === 'bank' ? ', a bank account' : ''}).${account.kind === 'bank' ? ' For this bank account, money coming in (deposits, e-transfers received, client payments) is negative and "Business income" (or "Personal income" if it is clearly personal, or "Rental income" if it is rent from a tenant); payments to credit cards and transfers to the user\'s own accounts are "Payment".' : ''} Put the array in the "transactions" field of your response. Also set "balance" to the account's current balance if the screenshot shows one, as a number in dollars the way the app shows it (negative only if the app shows it as negative or as a credit), otherwise null.`;

const budgetSchema = (cats: string[]) => ({
  type: 'object',
  additionalProperties: false,
  required: ['transactions', 'balance'],
  properties: {
    balance: { anyOf: [{ type: 'number' }, { type: 'null' }] },
    transactions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['date', 'merchant', 'amount', 'card', 'category', 'pending'],
        properties: {
          date: { type: 'string' },
          merchant: { type: 'string' },
          amount: { type: 'number' },
          card: { type: 'string', enum: ['Amex', 'RBC', 'Wealthsimple', 'Other'] },
          category: { type: 'string', enum: cats },
          pending: { type: 'boolean' },
        },
      },
    },
  },
});

/** Read one screenshot's transactions (unchecked: run each through budget.ts cleanRow). The image isn't kept. */
export async function readBudgetShot(
  shot: BudgetShot,
  todayIso: string,
  categories: string[],
  account: { name: string; card: string; kind?: string },
): Promise<{ rows: Record<string, unknown>[]; balance: number | null }> {
  const base64 = await shrinkBudgetShot(shot);
  const out = await askClaude<{ transactions?: unknown; balance?: unknown }>(base64, budgetPrompt(todayIso, categories, account), budgetSchema(categories));
  const rows = Array.isArray(out.transactions) ? (out.transactions.filter((x) => x && typeof x === 'object') as Record<string, unknown>[]) : [];
  const balance = typeof out.balance === 'number' && Number.isFinite(out.balance) ? out.balance : null;
  return { rows, balance };
}

// ---------- Sorting the grocery list ----------
export type ShopKind = 'spice' | 'pantry' | 'buy';
const SHOP_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['spice', 'pantry', 'buy'] } },
        required: ['name', 'kind'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

/** Sort grocery-list names: dried spices and seasonings, other pantry staples kept at home, or things to buy. */
export async function sortGroceries(names: string[]): Promise<Record<string, ShopKind>> {
  const prompt = `These names are from a meal plan's grocery list (some are recipe ingredients, with amounts). Sort each one:
- "spice": dried spices, dried herbs, seasonings and spice blends, salt and pepper (e.g. cumin, smoked paprika, garlic powder, Italian seasoning, red pepper flakes).
- "pantry": other things a home kitchen just has and doesn't shop for each day: water, ice, cooking spray, cooking oil, vinegar, baking soda, baking powder, sugar, flour, hot sauce, soy sauce, mustard, vanilla extract.
- "buy": food you'd actually shop for: produce (including FRESH herbs like fresh basil or cilantro), meat, fish, eggs, dairy, bread, snacks, drinks other than water, frozen and packaged foods, protein powder.
When unsure, choose "buy". Return every name exactly as given.

${names.map((n) => `- ${n}`).join('\n')}`;
  const out = await askClaudeMessages<{ items: { name: string; kind: ShopKind }[] }>([{ role: 'user', content: prompt }], SHOP_SCHEMA, 'low');
  const res: Record<string, ShopKind> = {};
  for (const x of out.items) res[x.name.trim().toLowerCase()] = x.kind;
  return res;
}

// ---------- Matching to the food database ----------
/** Best database food for a search term: all words first, then fewer words, then the plain name. */
function matchFood(search: string, name: string): DbFood | null {
  const words = search.split(/\s+/).filter(Boolean);
  for (let n = words.length; n >= 1; n--) {
    const hit = searchFoods(words.slice(0, n).join(' '), 1)[0];
    if (hit) return hit;
  }
  return searchFoods(name, 1)[0] ?? null;
}

function gramsFor(i: ScannedIngredient, food: DbFood | null): number {
  const q = i.quantity || 0;
  switch (i.unit) {
    case 'g':
      return q;
    case 'kg':
      return q * 1000;
    case 'oz':
      return q * OZ_G;
    case 'lb':
      return q * 453.6;
    case 'ml':
      return food ? (q * tbspGrams(food.name)) / 14.787 : q;
    case 'l':
      return food ? (q * 1000 * tbspGrams(food.name)) / 14.787 : q * 1000;
    case 'tbsp':
    case 'tsp':
    case 'cup':
      return food ? q * unitGrams(food.name, i.unit) : i.grams;
    case 'piece': {
      const p = food ? portionFor(food.name) : null;
      return p ? q * p.grams : i.grams;
    }
    case 'pinch':
      return 0.36 * Math.max(1, q);
    default:
      return 0; // to taste
  }
}

function amountLabel(i: ScannedIngredient, food: DbFood | null): string {
  const q = Math.round((i.quantity || 0) * 100) / 100;
  if (i.unit === 'to_taste') return 'to taste';
  if (i.unit === 'pinch') return q > 1 ? `${q} pinches` : 'a pinch';
  if (i.unit === 'piece') {
    const p = food ? portionFor(food.name) : null;
    return p ? `${q} × ${p.unit}` : `${q} (≈${Math.round(i.grams || 0)} g)`;
  }
  return `${q} ${i.unit}`;
}

/** Turn Claude's ingredients into recipe ingredients, with nutrition from the food database where it matches. */
export function toIngredients(scanned: Scanned): RecipeIngredient[] {
  return scanned.ingredients.map((i) => {
    const food = i.unit === 'to_taste' ? null : matchFood(i.search || i.name, i.name);
    const grams = gramsFor(i, food);
    const est = { calories: Math.round(i.calories || 0), protein: i.protein || 0, carbs: i.carbs || 0, fat: i.fat || 0 };
    const db = food && grams > 0 ? forGrams(food, grams) : null;
    // Flag it when there's no match, or the database and Claude disagree a lot (e.g. dried vs canned beans).
    const disagree = !!db && Math.max(db.calories, est.calories) > 40 && (db.calories > est.calories * 2 || db.calories < est.calories / 2);
    const m = db ?? est;
    return {
      id: uid(),
      name: i.name || i.text,
      amount: amountLabel(i, food) + (i.text && i.text.toLowerCase() !== (i.name || '').toLowerCase() ? ` · "${i.text}"` : ''),
      calories: m.calories,
      protein: Math.round(m.protein * 10) / 10,
      carbs: Math.round(m.carbs * 10) / 10,
      fat: Math.round(m.fat * 10) / 10,
      match: db ? food!.name : i.unit === 'to_taste' ? undefined : 'Claude’s estimate (not in the food database)',
      check: i.unit !== 'to_taste' && (!db || disagree),
    };
  });
}

// ---------- Meal photos ----------
export type MealWhere = 'home' | 'restaurant' | 'fast_food' | 'takeout';
export const MEAL_WHERE: { value: MealWhere; label: string }[] = [
  { value: 'home', label: 'Home-cooked' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'fast_food', label: 'Fast food' },
  { value: 'takeout', label: 'Takeout' },
];
export const eatenOut = (w: MealWhere) => w !== 'home';

export type MealItem = { name: string; portion: string; calories: number; protein: number; carbs: number; fat: number; sweet?: boolean };
export type MealQuestion = { question: string; options: string[] };
export type MealEstimate = { meal_name: string; items: MealItem[]; questions: MealQuestion[]; note: string };
/** Keeps the conversation so answers to follow-up questions refine the same estimate. */
export type MealChat = { messages: Msg[]; estimate: MealEstimate };

const MEAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_food', 'meal_name', 'items', 'questions', 'note'],
  properties: {
    is_food: { type: 'boolean' },
    meal_name: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'portion', 'calories', 'protein', 'carbs', 'fat', 'sweet'],
        properties: { name: { type: 'string' }, portion: { type: 'string' }, calories: num, protein: num, carbs: num, fat: num, sweet: { type: 'boolean' } },
      },
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'options'],
        properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } } },
      },
    },
    note: { type: 'string' },
  },
};

const WHERE_TEXT: Record<MealWhere, string> = {
  home: 'home-cooked',
  restaurant: 'a sit-down restaurant',
  fast_food: 'a fast-food chain',
  takeout: 'takeout or delivery',
};

function mealPrompt(where: MealWhere, place: string, notes: string, hasImage: boolean): string {
  const out = eatenOut(where);
  const said = notes.trim();
  const intro = hasImage
    ? `Estimate the calories and macros of the food I'm eating or about to eat, from this image${said ? ' and what I say about it' : ''}.

The image may be a photo of the food itself, or something about the food: a screenshot (for example of a chat, a recipe, an app or a website), a nutrition table or label, a menu, a package, or handwritten notes. Use whatever it shows. If it gives nutrition numbers (a label, a table, a calculation), use those numbers rather than your own guess, scaled to the amount I ate. When a table lists several amounts (for example 100 g, 200 g and 1 lb), use the row that matches what I said or what the image marks as mine (e.g. "200 g (your 4 tacos)"); if nothing says which, use the most likely row and ask how much I had.`
    : `Estimate the calories and macros of the food I describe below, which I'm eating or about to eat. There is no photo: work from my description. Where I give amounts or nutrition numbers, use them as given.`;
  return `${intro}

I'm tracking calories to lose weight, so an estimate that's too low hurts me more than one that's too high.

Where it's from: ${WHERE_TEXT[where]}${place.trim() ? ` (${place.trim()})` : ''}.${said ? `\n${hasImage ? 'What I say about it' : 'What I ate'}: ${said}` : ''}

Break the meal into its separate items (e.g. burger, fries, ketchup, drink). If I say I only want part of what the image shows (e.g. "just the turkey"), include only that. For each item:
- name: short, e.g. "Cheeseburger", "Fries", "96/4 ground turkey".
- portion: the amount, e.g. "about 1.5 cups", "6 oz patty", "200 g raw".
- calories, and protein, carbs and fat in grams, for that whole portion.

Count what's easy to miss: cooking oil and butter, dressings, sauces and dips, cheese, bread on the side, and sugary drinks. Don't add items I didn't mention or that the image doesn't show, though.
- sweet: true if the item is candy or a dessert (chocolate bars, candy, cookies, cake, pastries, donuts, ice cream, milkshakes, pie, sweet desserts). false for everything else, including protein bars, protein shakes, fruit and sweetened coffee.
${
  out
    ? `This food is from ${WHERE_TEXT[where]}. Restaurant and takeout food usually has bigger portions and more oil, butter, sugar and salt than the same dish made at home. Estimate on the HIGH side: use the upper end of what's plausible for each item, roughly 20–30% above a typical home-cooked version. If it's a chain menu item, look up its published nutrition for that exact item and size from what you know (e.g. a McDonald's Big Mac, a Tim Hortons medium double-double), assume it comes the standard way with its usual sauces and toppings unless I say otherwise, and then add 10–15% on top, since real portions vary and run bigger. A combo or meal means the main plus its default side and drink (medium size unless I say). If you're not sure which item I mean, pick the higher-calorie likely one and ask. Don't inflate numbers that come from a label or nutrition table I gave you.`
    : 'This is home-cooked. Give a realistic estimate, and round up when you are unsure.'
}

questions: up to 3 short questions whose answers would change your estimate the most, each with 2–4 short answer options. Examples: "Fried or grilled?", "Regular or diet soda?", "How much will you eat?" (with options like "All of it", "About half"). Don't ask about anything ${hasImage ? 'the image shows clearly or ' : ''}I already told you. If it's clear enough, ask none.
meal_name: a short name for the whole meal.
note: one short sentence on the biggest uncertainty in your estimate.

${hasImage ? "Set is_food to false only if neither the image nor what I say is about food or drink; then leave the rest empty." : 'Set is_food to false only if my description is not about food or drink; then leave the rest empty.'}`;
}

function cleanEstimate(raw: MealEstimate): MealEstimate {
  const r1 = (x: number) => Math.round((x || 0) * 10) / 10;
  return {
    meal_name: raw.meal_name?.trim() || 'Meal',
    note: raw.note?.trim() || '',
    questions: (raw.questions || []).filter((q) => q.question && q.options?.length).slice(0, 3),
    items: (raw.items || []).map((i) => ({ name: i.name, portion: i.portion, calories: Math.round(i.calories || 0), protein: r1(i.protein), carbs: r1(i.carbs), fat: r1(i.fat), sweet: !!i.sweet })),
  };
}

/** Estimate from a photo or screenshot (with optional notes), or from a description alone (photo null). */
export async function estimateMeal(base64Jpeg: string | null, where: MealWhere, place: string, notes: string): Promise<MealChat> {
  const prompt = mealPrompt(where, place, notes, !!base64Jpeg);
  const messages: Msg[] = [base64Jpeg ? photoTurn(base64Jpeg, prompt) : { role: 'user', content: prompt }];
  const raw = await askClaudeMessages<MealEstimate & { is_food: boolean }>(messages, MEAL_SCHEMA, 'high');
  if (!raw.is_food)
    throw new ScanError(
      base64Jpeg
        ? "Couldn't find any food in that image. Try a photo of the plate, a label or a screenshot, or describe what you ate."
        : "That doesn't sound like food. Describe what you ate, e.g. \"200 g raw ground turkey, 4 corn tortillas\"."
    );
  return { messages: [...messages, { role: 'assistant', content: JSON.stringify(raw) }], estimate: cleanEstimate(raw) };
}

/** Send the answers to Claude's questions (and anything else) and get an updated estimate. */
export async function refineMeal(chat: MealChat, answers: { question: string; answer: string }[], extra: string): Promise<MealChat> {
  const lines = answers.map((a) => `- ${a.question} ${a.answer}`);
  if (extra.trim()) lines.push(`- Also: ${extra.trim()}`);
  const text = `My answers:\n${lines.join('\n')}\n\nUpdate the whole estimate with these (same rules as before, keep every item). Only ask another question if it would still change the total a lot; usually ask none.`;
  const messages: Msg[] = [...chat.messages, { role: 'user', content: text }];
  const raw = await askClaudeMessages<MealEstimate & { is_food: boolean }>(messages, MEAL_SCHEMA, 'high');
  return { messages: [...messages, { role: 'assistant', content: JSON.stringify(raw) }], estimate: cleanEstimate(raw) };
}
