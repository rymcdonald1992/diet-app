import * as Notifications from 'expo-notifications';
import { isEaten, plannedFor } from './actions';
import { addDays, parseHM, today, WEEKDAY_LONG, WEEKDAYS, weekdayOf, weekStart } from './calc';
import { AppData, CustomReminder, MEAL_LABEL, MEALS, Meal } from './types';

const MEAL_EMOJI: Record<Meal, string> = { breakfast: '🍳', lunch: '🥗', dinner: '🍽️', snack: '🍎' };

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

function customRequests(r: CustomReminder, now: number): Req[] {
  if (!r.enabled || !r.times.length) return [];
  const content = { title: `${r.emoji} ${r.title}`.trim(), body: r.body || undefined, sound: true };
  const T = Notifications.SchedulableTriggerInputTypes;
  if (r.repeat === 'once') {
    return r.times
      .map((hm) => at(r.date, hm))
      .filter((d) => d.getTime() > now)
      .map((date) => ({ content, trigger: { type: T.DATE, date } }));
  }
  const everyDay = r.days.length === 7;
  return r.times.flatMap((hm): Req[] => {
    const { hour, minute } = parseHM(hm);
    if (everyDay) return [{ content, trigger: { type: T.DAILY, hour, minute } }];
    return r.days.map((weekday) => ({ content, trigger: { type: T.WEEKLY, weekday, hour, minute } }));
  });
}

/** How many iOS notification slots one custom reminder uses. */
export function slotsUsed(r: CustomReminder): number {
  return customRequests(r, Date.now()).length;
}

/** Unique names of the foods planned for a date (optionally leaving out ones already eaten). */
function foodsOn(data: AppData, date: string, skipEaten: boolean): string[] {
  const names = new Set<string>();
  for (const meal of MEALS)
    for (const x of plannedFor(data, date, meal)) if (!skipEaten || !isEaten(data, date, x.id)) names.add(x.name);
  return [...names];
}

/** Everything that should be scheduled, highest priority first. */
export function buildRequests(data: AppData): Req[] {
  const now = Date.now();
  const t = today();
  const r = data.reminders;
  const out: Req[] = [];

  // 1. Your own reminders come first.
  for (const c of data.customReminders) out.push(...customRequests(c, now));

  // 2. Daily grocery checks: today's foods in the morning, tomorrow's in the evening.
  if (r.shopping) {
    for (let i = 0; i < 7; i++) {
      const date = addDays(t, i);
      const checks = [
        { when: at(date, r.shopTodayTime), day: date, title: '🛒 Got everything for today?', skipEaten: true },
        {
          when: at(date, r.shopTomorrowTime),
          day: addDays(date, 1),
          title: `🛒 Ready for tomorrow (${WEEKDAY_LONG[weekdayOf(addDays(date, 1))]})?`,
          skipEaten: false,
        },
      ];
      for (const c of checks) {
        if (c.when.getTime() <= now) continue;
        const names = foodsOn(data, c.day, c.skipEaten);
        if (!names.length) continue;
        out.push({
          content: {
            title: c.title,
            body: 'Make sure you have: ' + names.slice(0, 10).join(', ') + (names.length > 10 ? '…' : ''),
            sound: true,
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: c.when },
        });
      }
    }
  }

  // 3. Planned meals over the next 7 days, soonest first.
  if (r.meals) {
    for (let i = 0; i < 7; i++) {
      const date = addDays(t, i);
      for (const meal of MEALS) {
        const items = plannedFor(data, date, meal).filter((x) => !isEaten(data, date, x.id));
        if (!items.length) continue;
        const when = at(date, r.times[meal]);
        if (when.getTime() <= now) continue;
        out.push({
          content: {
            title: `${MEAL_EMOJI[meal]} ${MEAL_LABEL[meal]} time`,
            body: 'On your plan: ' + items.map((x) => (x.servings !== 1 ? `${x.name} ×${x.servings}` : x.name)).join(', '),
            sound: true,
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
        });
      }
    }
  }
  return out;
}

/** Wipes and re-creates every scheduled notification from the current data. */
export async function rescheduleAll(data: AppData): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const reqs = buildRequests(data).slice(0, MAX_SCHEDULED);
  if (!reqs.length) return;
  if (!(await ensurePermission())) return;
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
