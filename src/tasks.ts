// "Did you do it?" — every task due on a day, from your reminders and plan, with whether it's done.
// The Today checklist, the "✅ Did it" notification buttons and the reminder scheduler all use this,
// so ticking something anywhere stops its remaining alerts for that day.
import { isEaten, isSkipped, plannedFor, setMealSkipped, togglePlanEaten } from './actions';
import { fmtHM, fmtWater, weekdayOf } from './calc';
import { logBed, nightOf, unlogBed } from './bed';
import { AppData, Meal, MEAL_LABEL, MEALS } from './types';
import { addWater, waterDrunk, waterGoalMl, waterServingMl, workoutsOn } from './water';
import { isRxDay } from './rx';
import { isFastFood, isSweet } from './treats';

export type TaskKind = 'weigh' | 'meal' | 'shop' | 'custom' | 'water' | 'workout' | 'bed' | 'creatine' | 'rx' | 'rule';

export type Task = {
  key: string; // 'weigh' | 'meal:<meal>' | 'shop-today' | 'shop-tomorrow' | 'custom:<id>' | 'water' | 'workout:<id>'
  kind: TaskKind;
  emoji: string;
  title: string;
  detail?: string;
  time: string; // "HH:MM", for ordering and display
  done: boolean;
};

export const MEAL_EMOJI: Record<Meal, string> = { breakfast: '🍳', lunch: '🥗', dinner: '🍽️', snack: '🍎' };

/** Checklist key for creatine dose n (0-based): 'creatine1', 'creatine2'… */
export const creatineKey = (n: number) => `creatine${n + 1}`;

export const weighedOn = (data: AppData, date: string) => data.weighIns.some((w) => w.date === date);

/** Daily rules ticked off on the checklist: no fast food, no candy/desserts. */
export const RULES = [
  { key: 'nofastfood', emoji: '🍔', title: 'No fast food today', test: isFastFood },
  { key: 'nosweets', emoji: '🍬', title: 'No candy or desserts today', test: isSweet },
] as const;
export const RULE_TIME = '21:00';

/** Foods logged on `date` that break a rule (they make it an F, ticked or not). */
export function ruleBroken(data: AppData, date: string, key: string): string[] {
  const rule = RULES.find((r) => r.key === key);
  if (!rule) return [];
  return data.entries.filter((e) => e.date === date && rule.test(e)).map((e) => e.name.replace(/ \([^()]*\)$/, ''));
}

/** Was a tick-only task ('shop-today', 'custom:<id>', …) marked done on this date? */
export const isTaskDone = (data: AppData, date: string, key: string) => (data.tasksDone[date] ?? []).includes(key);

function foodNames(data: AppData, date: string): string[] {
  const names = new Set<string>();
  for (const meal of MEALS) for (const x of plannedFor(data, date, meal)) names.add(x.name);
  return [...names];
}

const nextDay = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  const n = new Date(y, m - 1, d + 1);
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};

const list = (names: string[]) => names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '');

/** Everything due on `date`, in time order. */
export function tasksFor(data: AppData, date: string): Task[] {
  const r = data.reminders;
  const out: Task[] = [];

  if (r.weighNag) {
    out.push({ key: 'weigh', kind: 'weigh', emoji: '⚖️', title: 'Weigh in', time: r.weighStart, done: weighedOn(data, date) });
  }

  for (const meal of MEALS) {
    const items = plannedFor(data, date, meal);
    if (!items.length) continue;
    const skipped = isSkipped(data, date, meal);
    out.push({
      key: `meal:${meal}`,
      kind: 'meal',
      emoji: MEAL_EMOJI[meal],
      title: skipped ? `Skipped ${MEAL_LABEL[meal].toLowerCase()}` : `Ate ${MEAL_LABEL[meal].toLowerCase()}`,
      detail: skipped ? 'Skipped · no reminders, not graded' : list(items.map((x) => x.name)),
      time: r.times[meal],
      done: skipped || items.every((x) => isEaten(data, date, x.id)),
    });
  }

  if (r.shopping) {
    const todayFoods = foodNames(data, date);
    if (todayFoods.length)
      out.push({
        key: 'shop-today',
        kind: 'shop',
        emoji: '🛒',
        title: 'Have today’s foods',
        detail: list(todayFoods),
        time: r.shopTodayTime,
        done: isTaskDone(data, date, 'shop-today'),
      });
    const tomorrowFoods = foodNames(data, nextDay(date));
    if (tomorrowFoods.length)
      out.push({
        key: 'shop-tomorrow',
        kind: 'shop',
        emoji: '🛒',
        title: 'Have tomorrow’s foods',
        detail: list(tomorrowFoods),
        time: r.shopTomorrowTime,
        done: isTaskDone(data, date, 'shop-tomorrow'),
      });
  }

  for (const w of workoutsOn(data, date)) {
    const key = `workout:${w.id}`;
    out.push({ key, kind: 'workout', emoji: w.emoji, title: w.name, detail: `${w.minutes} min`, time: w.time, done: isTaskDone(data, date, key) });
  }

  if (r.water) {
    const goal = waterGoalMl(data);
    const drunk = waterDrunk(data, date);
    const u = data.profile.units;
    out.push({
      key: 'water',
      kind: 'water',
      emoji: '💧',
      title: `Drink ${fmtWater(goal, u)}`,
      detail: drunk >= goal ? `${fmtWater(drunk, u)} 🎉` : `${fmtWater(drunk, u)} so far · tap to log ${fmtWater(waterServingMl(data), u)}`,
      time: [...r.waterTimes].sort().at(-1) ?? '20:00',
      done: drunk >= goal,
    });
  }

  if (isRxDay(data, date)) out.push({ key: 'rx', kind: 'rx', emoji: '💊', title: 'Prescription', detail: `By ${fmtHM(r.rxTime)}`, time: r.rxTime, done: isTaskDone(data, date, 'rx') });
  if (r.creatine) {
    const times = [...r.creatineTimes].sort();
    times.forEach((hm, n) => {
      const key = creatineKey(n);
      out.push({ key, kind: 'creatine', emoji: '💊', title: `Creatine 5 g${times.length > 1 ? ` (${n + 1} of ${times.length})` : ''}`, detail: `By ${fmtHM(hm)}`, time: hm, done: isTaskDone(data, date, key) });
    });
  }

  if (r.bed) {
    const b = data.bedLog[date];
    out.push({
      key: 'bed',
      kind: 'bed',
      emoji: '🛏️',
      title: `In bed by ${fmtHM(r.bedTime)}`,
      detail: b ? `In bed at ${fmtHM(`${String(new Date(b).getHours()).padStart(2, '0')}:${String(new Date(b).getMinutes()).padStart(2, '0')}`)}` : 'Tap when you get into bed (evenings)',
      time: r.bedTime,
      done: !!b,
    });
  }

  for (const rule of RULES) {
    const broke = ruleBroken(data, date, rule.key);
    out.push({
      key: rule.key,
      kind: 'rule',
      emoji: rule.emoji,
      title: rule.title,
      detail: broke.length ? `You logged ${list(broke)}: counts as an F` : 'Tick it once the day’s done and you stuck to it',
      time: RULE_TIME,
      done: !broke.length && isTaskDone(data, date, rule.key),
    });
  }

  const iosWeekday = weekdayOf(date) + 1;
  for (const c of data.customReminders) {
    if (!c.enabled || !c.times.length) continue;
    const due = c.repeat === 'once' ? c.date === date : c.days.includes(iosWeekday);
    if (!due) continue;
    const key = `custom:${c.id}`;
    out.push({
      key,
      kind: 'custom',
      emoji: c.emoji,
      title: c.title || 'Reminder',
      detail: c.body || undefined,
      time: [...c.times].sort()[0],
      done: isTaskDone(data, date, key),
    });
  }

  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * Tick or untick a task. Meals tick off (and log) every planned food for that meal.
 * Weigh-ins need a number, so they're done by logging a weight instead (see logWeight).
 */
export function setTaskDone(d: AppData, date: string, key: string, on: boolean): AppData {
  if (key === 'weigh') return d; // needs a number: see logWeight
  if (key === 'bed') {
    if (!on) return unlogBed(d, date);
    // Only at night (5 PM–5 AM) and for tonight, so a morning tap can't overwrite last night.
    const now = new Date();
    const h = now.getHours();
    if (nightOf(now) !== date || (h >= 5 && h < 17)) return d;
    return logBed(d, now);
  }
  if (key === 'water') return on ? addWater(d, date, waterServingMl(d)) : d; // done once the goal is reached
  if (on && ruleBroken(d, date, key).length) return d; // logged fast food / a dessert: can't tick the rule
  if (key.startsWith('meal:')) {
    const meal = key.slice(5) as Meal;
    // A skipped meal shows as done: unticking it just un-skips; ticking it means you ate it after all.
    if (isSkipped(d, date, meal)) {
      const unskipped = setMealSkipped(d, date, meal, false);
      if (!on) return unskipped;
      d = unskipped;
    }
    let next = d;
    for (const x of plannedFor(d, date, meal)) if (isEaten(next, date, x.id) !== on) next = togglePlanEaten(next, date, meal, x.id);
    return next;
  }
  const cur = d.tasksDone[date] ?? [];
  const has = cur.includes(key);
  if (has === on) return d;
  const tasksDone = { ...d.tasksDone, [date]: on ? [...cur, key] : cur.filter((k) => k !== key) };
  // Keep the last ~90 days only.
  const keys = Object.keys(tasksDone).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - 90))) delete tasksDone[old];
  return { ...d, tasksDone };
}

export function logWeight(d: AppData, date: string, kg: number): AppData {
  return { ...d, weighIns: [...d.weighIns.filter((w) => w.date !== date), { date, kg, at: Date.now() }] };
}
