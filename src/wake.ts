// Wake-up alarm (iOS 26 AlarmKit, through expo-alarm-kit): real alarms that ring like the Clock app, through
// silent mode. Each morning a chain rings every few minutes from wake.time for an hour, and the rest of the chain
// is cancelled once you're up: today's weigh-in is logged or today's steps reach wake.steps.
import { holidayOn } from './holidays';
import { Platform } from 'react-native';
import { addDays, hmToMin, shiftTime, today, weekdayOf } from './calc';
import type { AppData } from './types';

type Kit = typeof import('expo-alarm-kit');

export const WAKE_EVERY_MIN = 3;
export const WAKE_FOR_MIN = 60;

let kit: Kit | null | undefined;
async function mod(): Promise<Kit | null> {
  if (kit !== undefined) return kit;
  kit = null;
  if (Platform.OS !== 'ios') return null;
  try {
    const k = await import('expo-alarm-kit');
    const Application = await import('expo-application');
    // The App Group the phone locks already use (see app.config.js).
    if (Application.applicationId && k.configure(`group.${Application.applicationId}`)) kit = k;
  } catch {
    kit = null; // not in this build of the app
  }
  return kit;
}

/** When the morning counts from: 30 minutes before the alarm. Steps and weigh-ins before then don't count. */
export const wakeFrom = (data: AppData) => shiftTime(data.wake.time, -30);

const fromMs = (date: string, hm: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, Math.floor(hmToMin(hm) / 60), hmToMin(hm) % 60).getTime();
};

/** Steps walked since the wake-up window opened on that day (0 if none yet, or not read yet). */
export function morningSteps(data: AppData, date: string): number {
  const m = data.wake.morning;
  return m && m.date === date && m.from === wakeFrom(data) ? m.steps : 0;
}

/** You're up that day: weighed in, or walked enough steps, since the wake-up window opened. */
export function upOn(data: AppData, date: string): boolean {
  const from = fromMs(date, wakeFrom(data));
  const weighed = data.weighIns.some((w) => w.date === date && (w.at ?? 0) >= from);
  return weighed || morningSteps(data, date) >= data.wake.steps;
}

const PHOTO_DAYS = 10;

/**
 * A watch photo's step count: why it can't count (null if it's fine). It must reach the goal, be a new photo, and not
 * show the same number as any photo from the last 10 days (so an old picture can't be reused). If the photo shows the
 * time, it must be within 15 minutes of now.
 */
export function watchPhotoProblem(data: AppData, date: string, steps: number, hash: string, shownTime: string, now = new Date()): string | null {
  const recent = (data.wake.photos ?? []).filter((p) => p.date >= addDays(date, -PHOTO_DAYS));
  if (recent.some((p) => p.hash === hash)) return 'That photo was already used. Take a new one.';
  if (recent.some((p) => p.steps === steps)) return `That’s the same step count (${steps.toLocaleString()}) as an earlier photo. Take a new one of your watch now.`;
  if (/^\d{1,2}:\d{2}$/.test(shownTime)) {
    const diff = Math.abs(hmToMin(shownTime) - (now.getHours() * 60 + now.getMinutes()));
    if (Math.min(diff, 1440 - diff) > 15) return `The watch in that photo shows ${shownTime}, not the time now. Take a new photo.`;
  }
  if (steps < data.wake.steps) return `${steps.toLocaleString()} steps so far. Walk to ${data.wake.steps.toLocaleString()} and take another photo.`;
  return null;
}

/** Count a watch photo: it stops the alarm (as walked steps) and is remembered so it can't be reused. */
export function addWatchPhoto(data: AppData, date: string, steps: number, hash: string): AppData {
  const photos = [...(data.wake.photos ?? []).filter((p) => p.date >= addDays(date, -PHOTO_DAYS)), { date, steps, hash }];
  const cur = morningSteps(data, date);
  return { ...data, wake: { ...data.wake, photos, morning: { date, from: wakeFrom(data), steps: Math.max(cur, steps) } } };
}

/** A morning with no alarm (sleep in). */
export const offOn = (data: AppData, date: string) =>
  (data.wake.offDays ?? []).includes(weekdayOf(date)) || (data.wake.holidaysOff !== false && !!holidayOn(date));

/** Ringing now (or due to): it's wake time today, you're not up yet, and the hour of repeats isn't over. */
export function wakePending(data: AppData, now = new Date()): boolean {
  if (!data.wake.on) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  const start = hmToMin(data.wake.time);
  return mins >= start && mins < start + WAKE_FOR_MIN && !offOn(data, today()) && !upOn(data, today());
}

/** Asks once for permission to set alarms (shows Apple's prompt the first time). */
export async function allowAlarms(): Promise<'authorized' | 'denied' | 'notDetermined' | 'unavailable'> {
  const k = await mod();
  if (!k) return 'unavailable';
  try {
    return await k.requestAuthorization();
  } catch {
    return 'unavailable';
  }
}

const at = (date: string, mins: number) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, Math.floor(mins / 60), mins % 60, 0);
};

let known: Record<string, string[]> | null = null; // "YYYY-MM-DD@HH:MM" -> alarm ids, the source of truth once loaded
let running: Promise<unknown> = Promise.resolve();

/**
 * Makes the phone's alarms match: a chain for today (if you're not up) and for tomorrow, at the current wake time,
 * and nothing else. Resolves to the alarm ids by "date@time", to keep in data.wake.ids across restarts.
 * Does nothing until alarms are allowed (data.wake.allowed).
 */
export function syncWake(data: AppData): Promise<Record<string, string[]>> {
  const go = async (): Promise<Record<string, string[]>> => {
    known ??= { ...data.wake.ids };
    const ids = known;
    const k = data.wake.allowed ? await mod() : null;
    if (!k) return { ...ids };
    if ((await k.requestAuthorization().catch(() => 'denied')) !== 'authorized') return { ...ids };
    const t = today();
    const start = hmToMin(data.wake.time);
    const want = new Set<string>();
    if (data.wake.on) for (const d of [t, addDays(t, 1)]) if (!offOn(data, d) && !upOn(data, d)) want.add(`${d}@${data.wake.time}`);
    // Cancel chains that aren't wanted any more: you're up, it's off, the time changed, or the day's gone.
    for (const key of Object.keys(ids)) {
      if (want.has(key)) continue;
      for (const id of ids[key]) await k.cancelAlarm(id).catch(() => false);
      delete ids[key];
    }
    // Schedule the missing ones, skipping times already past.
    const now = Date.now();
    for (const key of want) {
      if (ids[key]) continue;
      const d = key.slice(0, 10);
      const list: string[] = [];
      for (let m = 0; m < WAKE_FOR_MIN; m += WAKE_EVERY_MIN) {
        const when = at(d, start + m);
        if (when.getTime() <= now + 30_000) continue;
        const id = k.generateUUID();
        const ok = await k
          .scheduleAlarm({
            id,
            date: when,
            title: m === 0 ? '⏰ Time to get up' : `⏰ Still in bed? Weigh in or walk ${data.wake.steps} steps`,
            launchAppOnDismiss: true,
            stopButtonLabel: 'I’m up',
            snoozeButtonLabel: 'Snooze',
            snoozeDuration: WAKE_EVERY_MIN * 60,
            tintColor: '#16A34A',
          })
          .catch(() => false);
        if (ok) list.push(id);
      }
      ids[key] = list;
    }
    return { ...ids };
  };
  // One at a time, so two quick changes can't schedule the same chain twice.
  const next = running.then(go, go);
  running = next.catch(() => {});
  return next;
}
