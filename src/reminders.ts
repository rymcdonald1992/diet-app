import * as Notifications from 'expo-notifications';
import { isEaten, isSkipped, plannedFor, plannedOn } from './actions';
import { addDays, fmtHM, fmtWater, hmToMin, parseHM, shiftTime, today, WEEKDAY_LONG, WEEKDAYS, weekStart } from './calc';
import { creatineKey, isTaskDone, MEAL_EMOJI, weighedOn } from './tasks';
import { waterDrunk, waterServingMl } from './water';
import { recipeFor } from './recipes';
import { isPantryName } from './shopping';
import { rxDays } from './rx';
import { amountSuffix } from './portions';
import { AppData, CustomReminder, MEAL_LABEL, MEALS } from './types';

/** iOS keeps at most 64 pending notifications per app; keep one free for "send a test". */
export const MAX_SCHEDULED = 63;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensurePermission(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

export async function permissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return 'granted';
  return cur.canAskAgain ? 'undetermined' : 'denied';
}

function at(date: string, hm: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const { hour, minute } = parseHM(hm);
  return new Date(y, m - 1, d, hour, minute);
}

/** The week a shopping trip on `date` is for (Sat/Sun trips shop for the coming week). */
export function shoppingWeekFor(date: string): string {
  return weekStart(addDays(date, 2));
}

type Req = Notifications.NotificationRequestInput;

/** Notification buttons. "Did it" opens the app for a moment to tick the task off (reliable even if the app was closed). */
export const CATEGORY = { didIt: 'did-it', ate: 'ate-it', weigh: 'weigh-in', water: 'water', bed: 'bed' } as const;
export const ACTION = { done: 'done', skip: 'skip', logWeight: 'log-weight', drank: 'drank', inBed: 'in-bed' } as const;

async function registerCategories(): Promise<void> {
  const opts = { opensAppToForeground: true };
  await Notifications.setNotificationCategoryAsync(CATEGORY.didIt, [{ identifier: ACTION.done, buttonTitle: '✅ Did it', options: opts }]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.ate, [
    { identifier: ACTION.done, buttonTitle: '✅ Ate it', options: opts },
    { identifier: ACTION.skip, buttonTitle: '⏭️ Skip', options: opts },
  ]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.bed, [{ identifier: ACTION.inBed, buttonTitle: '🛏️ I’m in bed', options: opts }]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.water, [{ identifier: ACTION.drank, buttonTitle: '💧 Drank it', options: opts }]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.weigh, [
    {
      identifier: ACTION.logWeight,
      buttonTitle: '⚖️ Log weight',
      textInput: { submitButtonTitle: 'Save', placeholder: 'Your weight, e.g. 197.4' },
      options: opts,
    },
  ]);
}

/**
 * A repeating alert at `hm` on the given iOS weekdays (1 = Sunday … 7 = Saturday).
 * If the task is already done today and today's alert is still ahead, today's occurrence is
 * skipped by booking the next one as a one-off instead; opening the app later puts the repeat back.
 */
function repeating(content: Req['content'], hm: string, days: number[], doneToday: boolean, now: number): Req[] {
  const T = Notifications.SchedulableTriggerInputTypes;
  const { hour, minute } = parseHM(hm);
  const t = today();
  const tw = new Date(now).getDay() + 1;
  const skip = doneToday && days.includes(tw) && at(t, hm).getTime() > now;
  if (days.length === 7)
    return [skip ? { content, trigger: { type: T.DATE, date: at(addDays(t, 1), hm) } } : { content, trigger: { type: T.DAILY, hour, minute } }];
  return days.map((weekday) =>
    skip && weekday === tw
      ? { content, trigger: { type: T.DATE, date: at(addDays(t, 7), hm) } }
      : { content, trigger: { type: T.WEEKLY, weekday, hour, minute } },
  );
}

function customRequests(r: CustomReminder, now: number, doneToday = false): Req[] {
  if (!r.enabled || !r.times.length) return [];
  const content = {
    title: `${r.emoji} ${r.title}`.trim(),
    body: r.body || undefined,
    sound: true,
    categoryIdentifier: CATEGORY.didIt,
    data: { task: `custom:${r.id}`, open: 'today' },
  };
  if (r.repeat === 'once') {
    if (doneToday && r.date === today()) return [];
    return r.times
      .map((hm) => at(r.date, hm))
      .filter((d) => d.getTime() > now)
      .map((date) => ({ content, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date } }));
  }
  return r.times.flatMap((hm) => repeating(content, hm, r.days, doneToday, now));
}

/** How many iOS notification slots one custom reminder uses. */
export function slotsUsed(r: CustomReminder): number {
  return customRequests(r, Date.now()).length;
}

/** Unique names of the foods planned for a weekday (0 = Sunday). */
function foodsOnWeekday(data: AppData, weekday: number): string[] {
  const names = new Set<string>();
  for (const meal of MEALS)
    for (const x of plannedOn(data, weekday, meal)) {
      const key = x.name.trim().toLowerCase();
      if (!recipeFor(data, x.savedFoodId) && isPantryName(data, key, x.name)) continue; // water, salt, spices…
      names.add(recipeFor(data, x.savedFoodId) ? `ingredients for ${x.name}` : x.name);
    }
  return [...names];
}

/** Times of day ("HH:MM") the weigh-in reminder fires, from start to end every N minutes. */
export function timesBetween(start: string, endHm: string, every: number): string[] {
  const out: string[] = [];
  const end = hmToMin(endHm);
  const step = Math.max(1, every);
  for (let m = hmToMin(start); m <= end && out.length < 48; m += step)
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  return out;
}

export const weighTimes = (r: AppData['reminders']) => timesBetween(r.weighStart, r.weighEnd, r.weighEvery);

export { weighedOn };

/** Everything that should be scheduled, highest priority first. */
export function buildRequests(data: AppData): Req[] {
  const now = Date.now();
  const t = today();
  const r = data.reminders;
  const out: Req[] = [];

  // 1. Your own reminders come first.
  for (const c of data.customReminders) out.push(...customRequests(c, now, isTaskDone(data, t, `custom:${c.id}`)));

  // Evening report card.
  if (r.report) {
    const { hour, minute } = parseHM(r.reportTime);
    out.push({
      content: { title: '📋 Your report card is ready', body: 'See how you did today: food, water, steps, weigh-in and more.', sound: true, data: { open: 'progress' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute },
    });
  }

  // 2. Daily grocery checks: today's foods in the morning, tomorrow's in the evening.
  //    The week plan repeats, so these are weekly repeating alerts (one per weekday and check):
  //    they keep firing every day even if the app isn't opened. Fasting days (nothing planned) are skipped.
  if (r.shopping) {
    for (let k = 0; k < 7; k++) {
      const next = (k + 1) % 7;
      const checks = [
        { key: 'shop-today', hm: r.shopTodayTime, plan: k, title: '🛒 Got everything for today?' },
        { key: 'shop-tomorrow', hm: r.shopTomorrowTime, plan: next, title: `🛒 Ready for tomorrow (${WEEKDAY_LONG[next]})?` },
      ];
      for (const c of checks) {
        const names = foodsOnWeekday(data, c.plan);
        if (!names.length) continue;
        const content = {
          title: c.title,
          body: 'Make sure you have: ' + names.slice(0, 10).join(', ') + (names.length > 10 ? '…' : ''),
          sound: true,
          categoryIdentifier: CATEGORY.didIt,
          data: { task: c.key, open: 'today' },
        };
        out.push(...repeating(content, c.hm, [k + 1], isTaskDone(data, t, c.key), now)); // iOS weekday: 1 = Sunday
      }
    }
  }

  // 3. Weigh-in nag: every few minutes in the morning window until today's weight is logged.
  //    Not weighed today → repeating daily alerts (keep working even if the app isn't opened).
  //    Already weighed → one-off alerts for tomorrow only, so the rest of today stays quiet;
  //    logging tomorrow's weight re-plans from there.
  if (r.weighNag) {
    const content = {
      title: '⚖️ Time to weigh in',
      body: 'Step on the scale and log it. These stop as soon as you do.',
      sound: true,
      categoryIdentifier: CATEGORY.weigh,
      data: { task: 'weigh', open: 'progress' },
    };
    const weighed = weighedOn(data, t);
    for (const hm of weighTimes(r)) out.push(...repeating(content, hm, [1, 2, 3, 4, 5, 6, 7], weighed, now));
  }
  // Creatine: a reminder 30 min before each dose is due (until it's ticked off), with ✅ Did it.
  if (r.creatine) {
    [...r.creatineTimes].sort().forEach((hm, n) => {
      const key = creatineKey(n);
      const content = {
        title: '💊 Creatine time',
        body: `Take 5 g of creatine by ${fmtHM(hm)}. Tap ✅ Did it once you have.`,
        sound: true,
        categoryIdentifier: CATEGORY.didIt,
        data: { task: key, open: 'today' },
      };
      out.push(...repeating(content, shiftTime(hm, -30), [1, 2, 3, 4, 5, 6, 7], isTaskDone(data, t, key), now));
    });
  }

  // Prescription (every other weekday): 15 min before and at the time, for the next few doses, until it's ticked off.
  if (r.rx) {
    for (const d of rxDays(data, t, 5)) {
      if (d === t && isTaskDone(data, t, 'rx')) continue;
      for (const [m, title] of [[-15, '💊 Prescription in 15 min'], [0, '💊 Take your prescription']] as const) {
        const when = at(d, shiftTime(r.rxTime, m));
        if (when.getTime() <= now) continue;
        out.push({
          content: {
            title,
            body: `Take it by ${fmtHM(r.rxTime)}, then tap ✅ Did it.`,
            sound: true,
            categoryIdentifier: CATEGORY.didIt,
            data: { task: 'rx', open: 'today' },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
        });
      }
    }
  }

  // Tomorrow’s to-do list: 6 reminders, every 15 min from 75 min before it’s due until it’s due (8:00–9:15 PM), until it’s emailed.
  // They all come before the bedtime lock (9:30 PM), which blocks Mail.
  if (r.todo) {
    const sent = !!data.todo[addDays(t, 1)]?.sentAt;
    const due = hmToMin(r.todoBy);
    for (let m = -75; m <= 0; m += 15) {
      const title = m < 0 ? '📝 Tomorrow’s to-do list' : '📝 To-do list due now';
      const body =
        m < 0
          ? `Write tomorrow’s to-do list and email it to yourself by ${fmtHM(r.todoBy)} (Today tab).`
          : 'Email it now (Today tab), before the bedtime lock blocks Mail.';
      if (due + m < 0 || due + m >= 24 * 60) continue;
      out.push(...repeating({ title, body, sound: true, data: { open: 'today' } }, shiftTime(r.todoBy, m), [1, 2, 3, 4, 5, 6, 7], sent, now));
    }
  }

  // Bedtime: a wind-down alert, then bedtime and "still up?" every 15 min until you tap I'm in bed.
  if (r.bed) {
    const inBed = !!data.bedLog[t];
    const bt = fmtHM(r.bedTime);
    const alerts: { hm: string; title: string; body: string }[] = [];
    if (r.bedWindDown > 0)
      alerts.push({ hm: shiftTime(r.bedTime, -r.bedWindDown), title: '🌙 Time to wind down', body: `Bed at ${bt}. Screens down, get ready for bed.` });
    alerts.push({ hm: r.bedTime, title: `🛏️ Bedtime: ${bt}`, body: 'Head to bed, then tap 🛏️ I’m in bed.' });
    for (let k = 1; k <= r.bedFollowUps; k++) {
      const hm = shiftTime(r.bedTime, k * 15);
      if (hmToMin(hm) <= hmToMin(r.bedTime)) break; // don't wrap past midnight
      alerts.push({ hm, title: '🛏️ Still up?', body: `It’s ${k * 15} min past your ${bt} bedtime. Tap 🛏️ I’m in bed once you’re there.` });
    }
    for (const a of alerts) {
      const content = { title: a.title, body: a.body, sound: true, categoryIdentifier: CATEGORY.bed, data: { open: 'today' } };
      out.push(...repeating(content, a.hm, [1, 2, 3, 4, 5, 6, 7], inBed, now));
    }
  }

  // 4. Water: the daily goal split across a few reminders. Each one repeats (every 15 min by default)
  //    until that portion is logged: reminder n is done once you've had n × the portion today.
  if (r.water && r.waterTimes.length) {
    const u = data.profile.units;
    const serving = waterServingMl(data);
    const each = fmtWater(serving, u);
    const drunk = waterDrunk(data, t);
    const times = [...r.waterTimes].sort();
    times.forEach((hm, n) => {
      const done = drunk >= (n + 1) * serving - 1;
      const label = `${n + 1} of ${times.length}`;
      for (let k = 0; k <= r.waterFollowUps; k++) {
        const content = {
          title: k === 0 ? `💧 Water ${label}` : `💧 Still waiting on water ${label}`,
          body: `Drink about ${each}. Tap 💧 Drank it to log it.`,
          sound: true,
          categoryIdentifier: CATEGORY.water,
          data: { open: 'today' },
        };
        const at = shiftTime(hm, k * r.waterFollowEvery);
        if (k > 0 && hmToMin(at) <= hmToMin(hm)) break; // don't wrap past midnight
        out.push(...repeating(content, at, [1, 2, 3, 4, 5, 6, 7], done, now));
      }
    });
  }

  const dated: Req[] = [];

  // 5. Planned meals over the next 7 days, soonest first.
  if (r.meals) {
    for (let i = 0; i < 7; i++) {
      const date = addDays(t, i);
      for (const meal of MEALS) {
        if (isSkipped(data, date, meal)) continue;
        const items = plannedFor(data, date, meal).filter((x) => !isEaten(data, date, x.id));
        if (!items.length) continue;
        const when = at(date, r.times[meal]);
        if (when.getTime() <= now) continue;
        dated.push({
          content: {
            title: `${MEAL_EMOJI[meal]} ${MEAL_LABEL[meal]} time`,
            body: 'On your plan: ' + items.map((x) => x.name + amountSuffix(x).replace(' · ', ' ')).join(', '),
            sound: true,
            categoryIdentifier: CATEGORY.ate,
            data: { task: `meal:${meal}`, open: 'today' },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
        });
      }
    }
  }
  // Meal alerts use what's left, soonest first.
  const when = (q: Req) => ((q.trigger as { date?: Date }).date ?? new Date(0)).getTime();
  out.push(...dated.sort((a, b) => when(a) - when(b)));
  return out;
}

/** Wipes and re-creates every scheduled notification from the current data. */
export async function rescheduleAll(data: AppData): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const reqs = buildRequests(data).slice(0, MAX_SCHEDULED);
  if (!reqs.length) return;
  if (!(await ensurePermission())) return;
  await registerCategories().catch(() => {});
  for (const req of reqs) await Notifications.scheduleNotificationAsync(req);
}

/** Fires a reminder a few seconds from now so you can see what it looks like. */
export async function sendTest(r: Pick<CustomReminder, 'emoji' | 'title' | 'body'>): Promise<boolean> {
  if (!(await ensurePermission())) return false;
  await Notifications.scheduleNotificationAsync({
    content: { title: `${r.emoji} ${r.title}`.trim() || 'Reminder', body: r.body || undefined, sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5 },
  });
  return true;
}

export function scheduleSummary(r: CustomReminder, fmt: (hm: string) => string): string {
  const times = [...r.times].sort().map(fmt).join(', ');
  if (r.repeat === 'once') {
    const [y, m, d] = r.date.split('-').map(Number);
    const ds = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return `${ds} at ${times}`;
  }
  const days = [...r.days].sort();
  let dayText: string;
  if (days.length === 7) dayText = 'Every day';
  else if (days.join() === '2,3,4,5,6') dayText = 'Weekdays';
  else if (days.join() === '1,7') dayText = 'Weekends';
  else dayText = days.map((d) => WEEKDAYS[d - 1]).join(', ');
  return `${dayText} · ${times}`;
}
