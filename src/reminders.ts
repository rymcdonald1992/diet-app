import * as Notifications from 'expo-notifications';
import { isEaten, plannedFor, plannedOn } from './actions';
import { addDays, fmtHM, fmtWater, hmToMin, parseHM, today, WEEKDAY_LONG, WEEKDAYS, weekStart } from './calc';
import { isTaskDone, MEAL_EMOJI, weighedOn } from './tasks';
import { waterDrunk, waterGoal, workoutWaterMl } from './water';
import { AppData, CustomReminder, MEAL_LABEL, MEALS } from './types';

/** iOS keeps at most 64 pending notifications per app; leave a little headroom. */
export const MAX_SCHEDULED = 60;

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
export const CATEGORY = { didIt: 'did-it', ate: 'ate-it', weigh: 'weigh-in', water: 'water' } as const;
export const ACTION = { done: 'done', logWeight: 'log-weight', drank: 'drank' } as const;

async function registerCategories(): Promise<void> {
  const opts = { opensAppToForeground: true };
  await Notifications.setNotificationCategoryAsync(CATEGORY.didIt, [{ identifier: ACTION.done, buttonTitle: '✅ Did it', options: opts }]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.ate, [{ identifier: ACTION.done, buttonTitle: '✅ Ate it', options: opts }]);
  await Notifications.setNotificationCategoryAsync(CATEGORY.water, [{ identifier: ACTION.drank, buttonTitle: '💧 Drank a glass', options: opts }]);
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
  for (const meal of MEALS) for (const x of plannedOn(data, weekday, meal)) names.add(x.name);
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
  // 4. Workouts: drink up 2 hours before, and replace the sweat right after.
  if (r.workoutWater) {
    const T = Notifications.SchedulableTriggerInputTypes;
    for (const w of data.workouts) {
      const start = hmToMin(w.time);
      const extra = workoutWaterMl(data, w);
      const u = data.profile.units;
      const alerts = [
        { min: start - 120, title: `${w.emoji} ${w.name} at ${fmtHM(w.time)}`, body: `Drink about ${fmtWater(500, u)} now so you start hydrated.` },
        { min: start + w.minutes, title: `${w.emoji} ${w.name} done?`, body: `Drink about ${fmtWater(extra, u)} over the next hour to replace what you sweated.` },
      ];
      for (const a of alerts) {
        if (a.min < 0 || a.min >= 24 * 60) continue;
        out.push({
          content: { title: a.title, body: a.body, sound: true, categoryIdentifier: CATEGORY.water, data: { open: 'today' } },
          trigger: { type: T.WEEKLY, weekday: w.weekday + 1, hour: Math.floor(a.min / 60), minute: a.min % 60 },
        });
      }
    }
  }

  // 5. Water: a glass every couple of hours until today's goal is reached.
  if (r.water) {
    const content = {
      title: '💧 Drink a glass of water',
      body: 'Tap 💧 Drank a glass to log it. These stop for today once you hit your goal.',
      sound: true,
      categoryIdentifier: CATEGORY.water,
      data: { open: 'today' },
    };
    const hit = waterDrunk(data, t) >= waterGoal(data, t).ml;
    for (const hm of timesBetween(r.waterStart, r.waterEnd, r.waterEvery)) out.push(...repeating(content, hm, [1, 2, 3, 4, 5, 6, 7], hit, now));
  }

  const dated: Req[] = [];

  // 6. Planned meals over the next 7 days, soonest first.
  if (r.meals) {
    for (let i = 0; i < 7; i++) {
      const date = addDays(t, i);
      for (const meal of MEALS) {
        const items = plannedFor(data, date, meal).filter((x) => !isEaten(data, date, x.id));
        if (!items.length) continue;
        const when = at(date, r.times[meal]);
        if (when.getTime() <= now) continue;
        dated.push({
          content: {
            title: `${MEAL_EMOJI[meal]} ${MEAL_LABEL[meal]} time`,
            body: 'On your plan: ' + items.map((x) => (x.servings !== 1 ? `${x.name} ×${x.servings}` : x.name)).join(', '),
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
