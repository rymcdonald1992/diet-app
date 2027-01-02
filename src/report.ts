// Daily report card: a grade for each part of the day, and an overall grade.
import { isEaten, isSkipped, plannedFor } from './actions';
import { addDays, fmtHM, fmtWater, hmToMin, macroTargets, stepsOn, sumMacros, today, weekdayOf } from './calc';
import { bedScore, bedtimeFor, fmtDuration } from './bed';
import { programStatus, slotView } from './program';
import { absDue, KIND_LABEL } from './abs';
import { altOn } from './fifteenAlt';
import { creatineKey, isTaskDone, ruleBroken, weighedOn } from './tasks';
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
    weight: 5,
  });

  // No fast food / no candy or desserts: ticked on the Today checklist = A; logging one = F; not ticked by the end of the day = F.
  for (const [key, emoji, label] of [
    ['nofastfood', '🍔', 'No fast food'],
    ['nosweets', '🍬', 'No candy/desserts'],
  ] as const) {
    const broke = ruleBroken(data, date, key);
    const ticked = isTaskDone(data, date, key);
    items.push({
      key,
      emoji,
      label,
      score: broke.length ? 0 : ticked ? 100 : live ? null : 0,
      detail: broke.length
        ? broke.slice(0, 2).join(', ') + (broke.length > 2 ? ` +${broke.length - 2}` : '')
        : ticked ? 'Ticked ✓' : live ? 'Tick it on Today tonight' : 'Not ticked',
      weight: 15,
    });
  }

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
    weight: 10,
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

  // Creatine: each dose counts once its time has come (both = A, one of two = half).
  const cTimes = [...(data.reminders.creatineTimes ?? [])].sort();
  if (cTimes.length) {
    const doses = cTimes.map((hm, k) => ({ due: !live || nowMin >= hmToMin(hm), done: isTaskDone(data, date, creatineKey(k)) }));
    const taken = doses.filter((d) => d.done).length;
    const due = doses.filter((d) => d.due || d.done).length;
    items.push({
      key: 'creatine',
      emoji: '💊',
      label: 'Creatine',
      score: due ? pct(taken, due) : null,
      detail: `${taken} / ${cTimes.length} doses`,
      weight: 10,
    });
  }

  // 15-minute workout: Done for today on the 15 tab (every set filled in).
  const prog = programStatus(data, date);
  if (prog && data.program && date >= data.program.startedOn) {
    const did = Object.values(data.programLog).some((l) => l.date === date && !l.skipped);
    const alt = altOn(data, date);
    items.push({
      key: 'fifteen',
      emoji: '⏱️',
      label: '15 workout',
      score: did || alt ? 100 : prog.finished || live ? null : 0,
      detail: did ? 'Done ✓' : alt ? `${alt.type} instead ✓` : prog.finished ? 'Program finished' : live ? 'Not done yet' : 'Missed',
      weight: 15,
    });
  }

  // Forearms: graded only on its days (Tue, Thu, Sun), from when it was loaded.
  const faView = slotView(data, 'forearms');
  const fa = programStatus(faView, date);
  const faDays = data.locks.forearmsDays ?? [0, 2, 4];
  if (!data.locks.forearmsHidden && fa && faView.program && date >= faView.program.startedOn && faDays.includes(weekdayOf(date))) {
    const did = Object.values(faView.programLog).some((l) => l.date === date);
    items.push({
      key: 'forearms',
      emoji: '🦾',
      label: 'Forearms',
      score: did ? 100 : fa.finished || live ? null : 0,
      detail: did ? 'Done ✓' : fa.finished ? 'Program finished' : live ? 'Not done yet' : 'Missed',
      weight: 10,
    });
  }

  // Abs: graded on days something's due (not Tuesdays, not before the start date).
  const ab = absDue(data, date);
  if (ab) {
    const lockPassed = live && hmToMin(ab.lockAt) <= nowMin;
    items.push({
      key: 'abs',
      emoji: '🔥',
      label: `Abs: ${ab.kind === 'trigger' ? 'trigger' : 'foundational'}`,
      score: ab.done ? 100 : live ? null : 0,
      detail: ab.done ? 'Done ✓' : live ? `${KIND_LABEL[ab.kind]} due${lockPassed ? ' (locked)' : ''}` : 'Missed',
      weight: 10,
    });
  }

  // Daily reps (Strengthside): the morning screenshot, then one showing them finished.
  if (data.locks.repsMorning || data.locks.repsEvening) {
    const r = data.reps?.[date];
    const fin = !!r?.finished;
    const am = !!(r?.morning || fin);
    items.push({
      key: 'reps',
      emoji: '💪',
      label: 'Daily reps',
      score: fin ? 100 : live ? (am || nowMin < hmToMin(data.reminders.weighStart) ? null : 0) : am ? 50 : 0,
      detail: fin ? 'Finished ✓' : am ? (live ? 'Started, not finished yet' : 'Started, not finished') : live ? 'Not started' : 'Missed',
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
    weight: 5,
  });

  // Tomorrow's to-do list: emailed to yourself = A, whenever you send it (graded on the day you write it).
  if (data.reminders.todo) {
    const by = data.reminders.todoBy;
    const sent = data.todo[addDays(date, 1)]?.sentAt;
    const stillTime = date === today() && nowMin < hmToMin(by);
    items.push({
      key: 'todo',
      emoji: '📝',
      label: 'To-do list',
      score: sent ? 100 : stillTime ? null : 0, // sent at all = A
      detail: sent
        ? `Emailed ${new Date(sent).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} ✓`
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
