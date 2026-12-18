import * as Notifications from 'expo-notifications';
import { addDays, parseHM, today, weekStart } from './calc';
import { shoppingList } from './shopping';
import { AppData, MEAL_LABEL, MEALS, Meal } from './types';

const MEAL_EMOJI: Record<Meal, string> = { breakfast: '🍳', lunch: '🥗', dinner: '🍽️', snack: '🍎' };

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

function at(date: string, hm: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const { hour, minute } = parseHM(hm);
  return new Date(y, m - 1, d, hour, minute);
}

/** The week a shopping trip on `date` is for (Sat/Sun trips shop for the coming week). */
export function shoppingWeekFor(date: string): string {
  return weekStart(addDays(date, 2));
}

/**
 * Wipes and re-creates every reminder from the current plan. Cheap enough to run after each
 * change; iOS allows 64 pending notifications and this schedules at most ~30.
 */
export async function rescheduleAll(data: AppData): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const r = data.reminders;
  if (!r.meals && !r.shopping) return;
  if (!(await ensurePermission())) return;

  const now = Date.now();
  const t = today();

  if (r.meals) {
    for (let i = 0; i < 7; i++) {
      const date = addDays(t, i);
      for (const meal of MEALS) {
        const items = (data.plan[date]?.[meal] ?? []).filter((x) => !x.eaten);
        if (!items.length) continue;
        const when = at(date, r.times[meal]);
        if (when.getTime() <= now) continue;
        await Notifications.scheduleNotificationAsync({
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

  if (r.shopping) {
    // Next two shopping days.
    let scheduled = 0;
    for (let i = 0; i < 15 && scheduled < 2; i++) {
      const date = addDays(t, i);
      const [y, m, d] = date.split('-').map(Number);
      const weekday = new Date(y, m - 1, d).getDay() + 1; // 1 = Sunday
      if (weekday !== r.shopWeekday) continue;
      const when = at(date, r.shopTime);
      if (when.getTime() <= now) continue;
      const wk = shoppingWeekFor(date);
      const checked = new Set(data.shopChecked[wk] ?? []);
      const left = shoppingList(data, wk).filter((x) => !checked.has(x.key));
      const body = left.length
        ? `${left.length} item${left.length === 1 ? '' : 's'} to buy: ` +
          left.slice(0, 8).map((x) => x.name).join(', ') +
          (left.length > 8 ? '…' : '')
        : "Nothing on the list yet — plan this week's meals so you know what to buy.";
      await Notifications.scheduleNotificationAsync({
        content: { title: '🛒 Grocery run', body, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
      });
      scheduled++;
    }
  }
}
