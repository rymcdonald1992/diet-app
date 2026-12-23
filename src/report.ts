// Daily report card: a grade for each part of the day, and an overall grade.
import { isEaten, isSkipped, plannedFor } from './actions';
import { addDays, fmtHM, fmtWater, hmToMin, macroTargets, stepsOn, sumMacros, toISODate, today } from './calc';
import { bedScore, bedtimeFor, fmtDuration } from './bed';
import { weighedOn } from './tasks';
import { AppData, MEAL_LABEL, MEALS } from './types';
import { waterDrunk, waterGoalMl } from './water';

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export type ReportItem = {
  key: string;
  emoji: string;
  label: string;
  score: number | null; // 0–100; null = not graded (no data / not set up)
  detail: string; // e.g. "96 / 128 oz"
  weight: number; // share of the overall grade
};

export type Report = {
  date: string;
  inProgress: boolean; // today: the day isn't over yet
  items: ReportItem[];
  score: number | null;
  grade: Grade | null;
  wins: string[];
  workOn: string[];
};

export function gradeFor(score: number): Grade {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

export const GRADE_COLOR: Record<Grade, string> = { A: '#16A34A', B: '#65A30D', C: '#CA8A04', D: '#EA580C', F: '#DC2626' };

const pct = (have: number, want: number) => (want > 0 ? Math.max(0, Math.min(100, (have / want) * 100)) : null);
const n = (x: number) => Math.round(x).toLocaleString();

/**
 * Calories: within 10% of target is perfect. Going over costs more than coming in a bit under;
 * eating far too little is marked down too.
 */
function calorieScore(eaten: number, target: number): number {
  const diff = (eaten - target) / target;
  if (diff > 0.1) return Math.max(0, 100 - (diff - 0.1) * 400); // 20% over → 60
  if (diff < -0.1) return Math.max(0, 100 - (-diff - 0.1) * 250); // 30% under → 50
  return 100;
}

/**
 * How far through the day you are, for grading today "on pace": 0 at 7 AM, 1 at 10 PM.
 * Past days are always 1.
 */
function dayFraction(date: string, now: Date): number {
  if (date !== today()) return 1;
  const min = now.getHours() * 60 + now.getMinutes();
  return Math.max(0.1, Math.min(1, (min - 7 * 60) / (15 * 60)));
}

export function reportFor(data: AppData, date: string, now: Date = new Date()): Report {
  const u = data.profile.units;
  const frac = dayFraction(date, now);
  const live = date === today() && frac < 1; // today, day not over: grade on pace
  // First 1.5 hours are a grace period (nothing expected yet), then the expectation ramps up to the full goal.
  const paced = (have: number, want: number) => pct(have, want * (live ? Math.max(0, frac - 0.1) / 0.9 : 1));
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const entries = data.entries.filter((e) => e.date === date);
  const eaten = sumMacros(entries);
  // Skipped meals aren't held against you: their planned (uneaten) calories and protein come off the day's targets.
  const skippedMeals = MEALS.filter((m) => isSkipped(data, date, m));
  const skippedFood = sumMacros(skippedMeals.flatMap((m) => plannedFor(data, date, m).filter((x) => !isEaten(data, date, x.id))));
  const full = macroTargets(data, date);
  const target = {
    ...full,
    calories: Math.max(0, Math.round(full.calories - skippedFood.calories)),
    protein: Math.max(0, Math.round(full.protein - skippedFood.protein)),
  };
  const skipNote = skippedMeals.length ? ` (${skippedMeals.map((m) => MEAL_LABEL[m].toLowerCase()).join(', ')} skipped)` : '';
  const allSkipped = !entries.length && skippedMeals.length > 0 && target.calories === 0;
  const items: ReportItem[] = [];

  // Calories
  items.push({
    key: 'calories',
    emoji: '🎯',
    label: 'Calories',
    // During the day only going over counts against you; coming in under is judged once the day's done.
    score: allSkipped ? null : !entries.length ? (live ? null : 0) : live && eaten.calories <= target.calories ? 100 : calorieScore(eaten.calories, target.calories),
    detail: allSkipped ? `Meals skipped${skipNote}` : entries.length ? `${n(eaten.calories)} / ${n(target.calories)} cal${skipNote}` : live ? 'Nothing logged yet' : 'Nothing logged',
    weight: 25,
  });

  // Protein
  items.push({
    key: 'protein',
    emoji: '🥩',
    label: 'Protein',
    score: allSkipped || target.protein === 0 ? null : entries.length ? paced(eaten.protein, target.protein) : live ? null : 0,
    detail: `${n(eaten.protein)} / ${n(target.protein)} g${skipNote}`,
    weight: 10,
  });

  // Water
  const goal = waterGoalMl(data);
  const drunk = waterDrunk(data, date);
  items.push({ key: 'water', emoji: '💧', label: 'Water', score: paced(drunk, goal), detail: `${fmtWater(drunk, u)} / ${fmtWater(goal, u)}`, weight: 20 });

  // Steps (Apple Health)
  const steps = stepsOn(data, date);
  items.push({
    key: 'steps',
    emoji: '👟',
    label: 'Steps',
    score: data.health.connected && steps ? paced(steps, data.profile.stepGoal) : null,
    detail: !data.health.connected ? 'Connect Apple Health' : steps ? `${n(steps)} / ${n(data.profile.stepGoal)}` : 'No step data',
    weight: 15,
  });

  // Weigh-in
  const weighed = weighedOn(data, date);
  const stillTime = live && nowMin < hmToMin(data.reminders.weighEnd);
  items.push({
    key: 'weigh',
    emoji: '⚖️',
    label: 'Weigh-in',
    score: weighed ? 100 : stillTime ? null : 0,
    detail: weighed ? 'Logged' : stillTime ? 'Not yet' : 'Missed',
    weight: 10,
  });

  // Meal plan
  // Skipped meals don't count: only meals you meant to eat are graded.
  const planned = MEALS.filter((m) => !isSkipped(data, date, m)).flatMap((m) => plannedFor(data, date, m));
  const ate = planned.filter((x) => isEaten(data, date, x.id)).length;
  items.push({
    key: 'plan',
    emoji: '📅',
    label: 'Meal plan',
    score: planned.length ? paced(ate, planned.length) : null,
    detail: planned.length ? `${ate} / ${planned.length} planned foods${skipNote}` : skippedMeals.length ? `Meals skipped${skipNote}` : 'Nothing planned',
    weight: 10,
  });

  // Bedtime: last night's (the night before this day).
  if (data.reminders.bed) {
    const night = addDays(date, -1);
    const b = bedtimeFor(data, night);
    const late = b ? b.lateMin : 0;
    const when = b ? b.at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    items.push({
      key: 'bed',
      emoji: '🛏️',
      label: 'Bedtime',
      score: b ? bedScore(late, b.grace) : night < firstDataDate(data) ? null : 0,
      detail: b
        ? `${b.source === 'health' ? 'Asleep' : 'In bed'} ${when}${late > b.grace ? ` (${late} min after ${fmtHM(b.target)})` : ' ✓'}${b.sleepMin ? ` · ${fmtDuration(b.sleepMin)} sleep` : ''}`
        : 'No sleep data or “I’m in bed” last night',
      weight: 15,
    });
  }

  // Habits
  const habits = data.profile.habits;
  const done = (data.habitsDone[date] ?? []).filter((h) => habits.includes(h)).length;
  items.push({
    key: 'habits',
    emoji: '✅',
    label: 'Habits',
    score: habits.length ? (live ? null : pct(done, habits.length)) : null,
    detail: habits.length ? `${done} / ${habits.length}${live ? ' (graded tonight)' : ''}` : 'No habits set',
    weight: 10,
  });

  // Tomorrow's to-do list, emailed to yourself by the deadline (graded on the day you write it).
  if (data.reminders.todo) {
    const by = data.reminders.todoBy;
    const sent = data.todo[addDays(date, 1)]?.sentAt;
    const sentMin = sent ? new Date(sent).getHours() * 60 + new Date(sent).getMinutes() : 0;
    const sentDay = sent ? toISODate(new Date(sent)) : '';
    const onTime = !!sent && (sentDay < date || (sentDay === date && sentMin <= hmToMin(by)));
    const stillTime = date === today() && nowMin < hmToMin(by);
    items.push({
      key: 'todo',
      emoji: '📝',
      label: 'To-do list',
      score: sent ? (onTime ? 100 : 60) : stillTime ? null : 0,
      detail: sent
        ? `Emailed ${new Date(sent).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${onTime ? ' ✓' : ' (late)'}`
        : stillTime
          ? `Due by ${fmtHM(by)}`
          : 'Not sent',
      weight: 10,
    });
  }

  // Days before you started using the app aren't graded.
  if (date < firstDataDate(data)) for (const x of items) x.score = null;

  const graded = items.filter((x) => x.score !== null);
  const totalWeight = graded.reduce((s, x) => s + x.weight, 0);
  const score = totalWeight ? graded.reduce((s, x) => s + (x.score as number) * x.weight, 0) / totalWeight : null;
  const wins = graded.filter((x) => (x.score as number) >= 90).map((x) => x.label.toLowerCase());
  const workOn = graded
    .filter((x) => (x.score as number) < 70)
    .sort((a, b) => (a.score as number) - (b.score as number))
    .map((x) => `${x.label.toLowerCase()} (${x.detail})`);

  return {
    date,
    inProgress: live,
    items,
    score: score === null ? null : Math.round(score),
    grade: score === null ? null : gradeFor(score),
    wins,
    workOn,
  };
}

/** The first day the app has any data for (start of report card history). */
export function firstDataDate(data: AppData): string {
  const dates = [
    ...data.entries.map((e) => e.date),
    ...data.weighIns.map((w) => w.date),
    ...Object.keys(data.water),
    ...Object.keys(data.habitsDone),
    ...Object.keys(data.tasksDone),
    ...Object.keys(data.planEaten),
    ...Object.keys(data.health.steps),
  ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const t = today();
  return dates.length ? dates.reduce((a, b) => (a < b ? a : b), t) : t;
}
