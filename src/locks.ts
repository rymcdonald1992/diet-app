// Phone locks (Screen Time). From a deadline until the task is logged, other apps are shielded:
// - Water: at each water reminder time (+ a grace period) until that portion is logged.
// - Weigh-in: at the end of the weigh-in window until today's weight is logged.
// - Daily reps: from the start of the weigh-in window until today's reps screenshot is in, and from
//   5 PM (by default) until a screenshot shows them finished (read by AI on the Reps tab).
// Each deadline is a repeating DeviceActivity schedule (deadline → 23:59). Its start runs inside the
// ActivityMonitor extension, so the lock kicks in even when the app is closed. When a task is logged the
// app unlocks right away and tells that schedule not to fire again before tomorrow.
import { Platform } from 'react-native';
import { addDays, fmtHM, hmToMin, shiftTime, stepsOn, today, weekdayOf } from './calc';
import { isRxDay, nextRxDay } from './rx';
import { programStatus, slotView } from './program';
import { absDay, absDue, LOCK_TIME, nextDayOf } from './abs';
import { altOn } from './fifteenAlt';
import { bikeDoneOn, bikePlannedOn, PLAN_NOTE } from './bikePlan';
import { isRideActive } from './rideState';
import { completeDays } from './budgetLock';
import { creatineKey, isTaskDone, weighedOn } from './tasks';
import { AppData, LockPending } from './types';
import { waterDrunk, waterServingMl } from './water';
import { mondayOf, sportsOn, weekPlanned } from './sportsCalendar';

export const LOCKED_APPS = 'locked_apps'; // picker selection: apps to lock ('chosen' mode)
export const BANNED_APPS = 'banned_apps'; // picker selection: apps that are never allowed (blocked all day, every day)
export const ALLOWED_APPS = 'allowed_apps'; // picker selection: apps that always stay open
const SHIELD_ID = 'diet_lock';
const PREFIX = 'dietlock_';

export type Checkpoint = {
  id: string;
  hm: string;
  emoji: string;
  label: string;
  done: boolean;
  shieldTitle: string; // what a locked app shows while this one is due
  shieldBody: string;
  open: string; // tab the shield's notification opens
  nextDue?: string; // YYYY-MM-DD it's next due, when that isn't simply tomorrow (e.g. every other weekday)
  end?: string; // a time window (e.g. bedtime) instead of "until done": locked from hm until end, across midnight
};

const inWindow = (c: Checkpoint, mins: number) => {
  const s = hmToMin(c.hm);
  const e = hmToMin(c.end!);
  return s < e ? mins >= s && mins < e : mins >= s || mins < e;
};

/** Today's lock deadlines and whether each one's task is done. */
export function lockCheckpoints(data: AppData, date = today()): Checkpoint[] {
  const l = data.locks;
  const out: Checkpoint[] = [];
  if (l.water && data.reminders.waterTimes.length) {
    const serving = waterServingMl(data);
    const drunk = waterDrunk(data, date);
    const times = [...data.reminders.waterTimes].sort();
    times.forEach((hm, n) => {
      const at = shiftTime(hm, l.waterGraceMin);
      out.push({
        id: `water${n + 1}`,
        hm: hmToMin(at) < hmToMin(hm) ? '23:30' : at, // never wrap past midnight
        emoji: '💧',
        label: `Water ${n + 1} of ${times.length}`,
        done: drunk >= (n + 1) * serving - 1,
        shieldTitle: '💧 Drink water first',
        shieldBody: `Log water ${n + 1} of ${times.length} in My Diet and everything unlocks.`,
        open: 'today',
      });
    });
  }
  if (l.weigh)
    out.push({
      id: 'weigh',
      hm: data.reminders.weighEnd,
      emoji: '⚖️',
      label: 'Weigh in',
      done: weighedOn(data, date),
      shieldTitle: '⚖️ Weigh in first',
      shieldBody: 'Log today’s weight in My Diet and everything unlocks.',
      open: 'progress',
    });
  if (l.creatine && data.reminders.creatineTimes?.length) {
    const times = [...data.reminders.creatineTimes].sort();
    times.forEach((hm, n) =>
      out.push({
        id: creatineKey(n),
        hm,
        emoji: '💊',
        label: `Creatine ${n + 1} of ${times.length}`,
        done: isTaskDone(data, date, creatineKey(n)),
        shieldTitle: '💊 Take your creatine first',
        shieldBody: 'Take 5 g, then tick it off on the Today tab in My Diet (or tap ✅ Did it on the reminder).',
        open: 'today',
      }),
    );
  }
  // Forearms: on its days (Tue, Thu, Sun), from forearmsTime until that day's session is done. Other days count as done.
  const fa = programStatus(slotView(data, 'forearms'), date);
  if (l.forearms && !l.forearmsHidden && fa && !fa.finished && date >= fa.program.startedOn) {
    const days = l.forearmsDays ?? [0, 2, 4];
    const on = (d: string) => days.includes(weekdayOf(d));
    let nextOn: string | undefined;
    for (let d = addDays(date, 1), i = 0; i < 8; d = addDays(d, 1), i++)
      if (on(d)) {
        nextOn = d;
        break;
      }
    out.push({
      id: 'forearms',
      hm: l.forearmsTime ?? '17:00',
      emoji: '🦾',
      label: 'Forearms',
      done: !on(date) || fa.doneToday,
      nextDue: nextOn === addDays(date, 1) ? undefined : nextOn,
      shieldTitle: '🦾 Forearms day',
      shieldBody: 'Do today’s Forearms session, fill in every set on the Forearms tab in My Diet, then tap ✅ Done for today.',
      open: 'forearms',
    });
  }
  // 15-minute workout: an early time on some weekdays and a later one on the rest. Each is its own daily
  // background schedule; on days it doesn't apply it counts as done until its next day.
  const prog = programStatus(data, date);
  if (l.fifteen && prog && !prog.finished && date >= (l.fifteenFrom ?? '')) {
    const early = l.fifteenEarlyDays ?? [];
    const applies = (d: string, isEarly: boolean) => d >= (l.fifteenFrom ?? '') && early.includes(weekdayOf(d)) === isEarly;
    const next = (isEarly: boolean) => {
      for (let d = addDays(date, 1), i = 0; i < 8; d = addDays(d, 1), i++) if (applies(d, isEarly)) return d;
      return undefined;
    };
    for (const isEarly of [true, false]) {
      if (isEarly && !early.length) continue;
      if (!isEarly && early.length === 7) continue;
      out.push({
        id: isEarly ? 'fifteenam' : 'fifteenpm',
        hm: isEarly ? l.fifteenEarly : l.fifteenLate,
        emoji: '⏱️',
        label: '15-minute workout',
        done: !applies(date, isEarly) || prog.doneToday || !!altOn(data, date),
        nextDue: next(isEarly),
        shieldTitle: '⏱️ Do your 15 minutes first',
        shieldBody: 'Do today’s session, fill in weight and reps for every set on the 15 tab in My Diet, then tap ✅ Done for today.',
        open: 'fifteen',
      });
    }
  }
  // Abs program: trigger days lock at 12 pm and foundational days (Wed, Sat) at 5 pm, until that day's session is
  // logged. Tuesdays and days before the start date count as done until the next day of that kind.
  if (l.abs) {
    const due = absDue(data, date);
    const kindToday = absDay(data, date);
    for (const [id, kinds, label] of [
      ['absfound', ['f1', 'f2'], 'Abs: foundational workout'],
      ['abstrigger', ['trigger'], 'Abs: trigger session'],
    ] as const) {
      const isToday = kindToday.started && kindToday.kind !== 'rest' && (kinds as readonly string[]).includes(kindToday.kind);
      const nextOn = nextDayOf(data, addDays(date, 1), [...kinds]);
      out.push({
        id,
        hm: LOCK_TIME[kinds[0]],
        emoji: '🔥',
        label,
        done: !isToday || !!due?.done,
        nextDue: nextOn === addDays(date, 1) ? undefined : (nextOn ?? addDays(date, 366)),
        shieldTitle: id === 'absfound' ? '🔥 Abs: foundational workout first' : '🔥 Abs: trigger session first',
        shieldBody:
          id === 'absfound'
            ? 'Do today’s foundational workout, fill in every set on the Abs tab in My Diet, then tap ✅ Done.'
            : 'Do a quick trigger circuit (any 3 exercises), then log it on the Abs tab in My Diet.',
        open: 'abs',
      });
    }
  }
  // Bike days (Tue 4x4, Fri Rip, Sun 300 calories): 4:30 pm until a ride of 10+ minutes is in Apple Health.
  if (l.bike) {
    const from = l.bikeFrom ?? '';
    const on = (d: string) => d >= from && !!bikePlannedOn(d);
    let nextOn: string | undefined;
    for (let d = addDays(date, 1), i = 0; i < 8; d = addDays(d, 1), i++)
      if (on(d)) {
        nextOn = d;
        break;
      }
    const k = bikePlannedOn(date);
    out.push({
      id: 'bike',
      hm: l.bikeTime ?? '16:30',
      emoji: '🚴',
      label: k ? `Bike: ${k === '4x4' ? '4×4' : k === 'rip' ? 'Rip intervals' : '300-calorie ride'} (${PLAN_NOTE[k]})` : 'Bike ride',
      done: !on(date) || bikeDoneOn(data, date),
      nextDue: nextOn === addDays(date, 1) ? undefined : nextOn,
      shieldTitle: '🚴 Bike day: ride first',
      shieldBody: 'Do today’s ride on the iPad and tap 🏁 Finish & save. It unlocks once the ride is in Apple Health (or your Watch records it).',
      open: 'bike',
    });
  }
  // Budget: 6:30 pm until today's screenshots are uploaded, and the morning after a missed day.
  if (l.budget) {
    const ups = completeDays(data.budget_uploads ?? {}, data.budget_accounts ?? []);
    const upToday = !!ups[date];
    const ever = Object.keys(ups).some((k) => k < date);
    out.push({
      id: 'budget',
      hm: '18:30',
      emoji: '💳',
      label: 'Budget screenshots',
      done: upToday,
      shieldTitle: '💳 Upload your budget screenshots',
      shieldBody: 'Upload today’s screenshots for every account on the Budget tab in My Diet.',
      open: 'budget',
    });
    // Carry-over: starts when bedtime ends (or at midnight), only on a day after a missed one. Uploading today means
    // tomorrow is fine, so the schedule skips ahead two days; before the first-ever upload it stays off.
    const bedOn = l.bedtime;
    out.push({
      id: 'budgetcarry',
      hm: bedOn ? shiftTime(l.bedEnd, 1) : '00:00',
      emoji: '💳',
      label: 'Missed budget upload',
      done: upToday || !ever || !!ups[addDays(date, -1)],
      nextDue: upToday ? addDays(date, 2) : !ever ? addDays(date, 366) : undefined,
      shieldTitle: '💳 Yesterday’s budget upload was missed',
      shieldBody: 'Upload today’s screenshots for every account on the Budget tab in My Diet to unlock.',
      open: 'budget',
    });
  }
  // Mondays: put this week's sports in Apple Calendar (or say there are none). Other days count as done until next Monday.
  if (l.sportsWeek) {
    const monday = weekdayOf(date) === 1;
    const nextMon = addDays(mondayOf(date), 7);
    out.push({
      id: 'sportsweek',
      hm: l.sportsWeekTime ?? '08:00',
      emoji: '📅',
      label: 'This week’s sports in your calendar',
      done: !monday || weekPlanned(data, date),
      nextDue: nextMon === addDays(date, 1) ? undefined : nextMon,
      shieldTitle: '📅 Plan this week’s sports',
      shieldBody: data.sports.calendarId
        ? `Put this week’s sports in your “${data.sports.calendarName || 'Sports'}” calendar, then open My Diet to check (or tap No sports this week).`
        : 'Open My Diet and connect Apple Calendar (Me tab, Sports calendar), then put this week’s sports in it.',
      open: 'me',
    });
  }
  // Walk: on days with no sport planned (Apple Calendar or the Workouts list), from walkTime until today's steps
  // (Apple Health + exercise added without the watch) reach walkSteps. Sport days count as done, and the schedule skips ahead to the next day without one.
  if (l.walk) {
    const goal = l.walkSteps ?? 5000;
    const sport = (d: string) => sportsOn(data, d).length > 0;
    const steps = stepsOn(data, date) ?? 0;
    let nextDue: string | undefined;
    for (let d = addDays(date, 1), i = 0; i < 8; d = addDays(d, 1), i++)
      if (!sport(d)) {
        nextDue = d;
        break;
      }
    out.push({
      id: 'walk',
      hm: l.walkTime ?? '14:00',
      emoji: '🚶',
      label: `Walk to ${goal.toLocaleString()} steps`,
      done: sport(date) || steps >= goal,
      nextDue: nextDue === addDays(date, 1) ? undefined : nextDue,
      shieldTitle: '🚶 Go for a walk',
      shieldBody: `No sport today, so walk until you’re at ${goal.toLocaleString()} steps (${steps.toLocaleString()} so far), then open My Diet to check.`,
      open: 'today',
    });
  }
  // Prescription: always scheduled when on, so the daily background schedule exists; days it isn't due count as done.
  if (l.rx && data.reminders.rx) {
    const due = isRxDay(data, date);
    out.push({
      id: 'rx',
      hm: data.reminders.rxTime,
      emoji: '💊',
      label: 'Prescription',
      done: !due || isTaskDone(data, date, 'rx'),
      nextDue: nextRxDay(data, date) ?? undefined,
      shieldTitle: '💊 Take your prescription',
      shieldBody: 'Take it, then tick off Prescription on the Today tab in My Diet (or tap ✅ Did it on the reminder).',
      open: 'today',
    });
  }
  const reps = data.reps?.[date];
  if (l.repsMorning)
    out.push({
      id: 'repsam',
      hm: data.reminders.weighStart,
      emoji: '💪',
      label: 'Reps screenshot',
      done: !!(reps?.morning || reps?.finished),
      shieldTitle: '💪 Screenshot your reps first',
      shieldBody: 'Screenshot today’s reps in Strengthside, then add it on the Reps tab in My Diet.',
      open: 'reps',
    });
  if (l.repsEvening)
    out.push({
      id: 'repspm',
      hm: l.repsEveningTime,
      emoji: '💪',
      label: 'Daily reps',
      done: !!reps?.finished,
      shieldTitle: '💪 Finish your daily reps',
      shieldBody: 'Finish them in Strengthside, then add a screenshot showing they’re done on the Reps tab in My Diet.',
      open: 'reps',
    });
  out.sort((a, b) => hmToMin(a.hm) - hmToMin(b.hm));
  if (l.bedtime) {
    // A night belongs to the evening it starts on: after midnight it's still the night before.
    const off = l.bedOffNights ?? [];
    const now = new Date();
    const evening = date === today() && now.getHours() * 60 + now.getMinutes() < hmToMin(l.bedEnd) ? addDays(date, -1) : date;
    const offTonight = off.includes(weekdayOf(evening));
    let nextOn: string | undefined;
    for (let d = addDays(evening, 1), i = 0; i < 7 && off.length < 7; d = addDays(d, 1), i++)
      if (!off.includes(weekdayOf(d))) {
        nextOn = d;
        break;
      }
    out.push({
      id: 'bedtime',
      hm: l.bedStart,
      end: l.bedEnd,
      emoji: '🌙',
      label: 'Bedtime',
      done: offTonight,
      nextDue: offTonight ? nextOn : undefined,
      shieldTitle: '🌙 Bedtime',
      shieldBody: `Your phone’s locked until ${fmtHM(l.bedEnd)}. Put it down and get some sleep.`,
      open: 'today',
    });
  }
  return out;
}

/** The checkpoints that are past their deadline and not done yet, plus a time window you're in (what's locking the phone now). */
export function overdue(data: AppData, now = new Date()): Checkpoint[] {
  const mins = now.getHours() * 60 + now.getMinutes();
  return lockCheckpoints(data).filter((c) => (c.end ? !c.done && inWindow(c, mins) : !c.done && hmToMin(c.hm) <= mins));
}

// ---- native side ---------------------------------------------------------------------------------

type RNDA = typeof import('react-native-device-activity');
type ShieldActions = import('react-native-device-activity').ShieldActions;
let mod: RNDA | null | undefined;
/** The Screen Time module, or null in Expo Go / builds without it / other platforms. */
export function screenTime(): RNDA | null {
  if (mod !== undefined) return mod;
  mod = null;
  if (Platform.OS !== 'ios') return mod;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require('react-native-device-activity') as RNDA;
    if (m.isAvailable()) mod = m;
  } catch {}
  return mod;
}

export const isApproved = () => {
  const m = screenTime();
  return !!m && m.getAuthorizationStatus() === 2;
};

/** Midnight at the start of a date. */
const startOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const startOfTomorrow = () => {
  const [y, mo, d] = addDays(today(), 1).split('-').map(Number);
  return new Date(y, mo - 1, d);
};

/** The shield (lock screen) for one checkpoint. Its button sends a notification that opens My Diet. */
function shieldFor(c: Pick<Checkpoint, 'shieldTitle' | 'shieldBody' | 'open'>) {
  const config = {
    title: c.shieldTitle,
    subtitle: c.shieldBody,
    primaryButtonLabel: 'Open My Diet',
    secondaryButtonLabel: 'OK',
    iconSystemName: 'lock.fill',
    backgroundBlurStyle: 2 as const, // UIBlurEffectStyle.dark
  };
  const actions: ShieldActions = {
    primary: {
      type: 'sendNotification',
      payload: { title: c.shieldTitle, body: 'Tap to open My Diet.', sound: 'default', userInfo: { open: c.open } },
      behavior: 'defer',
    },
    secondary: { behavior: 'close' },
  };
  return { config, actions };
}

const lockActions = (data: AppData) =>
  data.locks.mode === 'all'
    ? { on: { type: 'enableBlockAllMode' } as const, off: { type: 'disableBlockAllMode' } as const }
    : {
        on: { type: 'blockSelection', familyActivitySelectionId: LOCKED_APPS } as const,
        off: { type: 'unblockSelection', familyActivitySelectionId: LOCKED_APPS } as const,
      };

function unlockNow(m: RNDA) {
  m.disableBlockAllMode('diet-unlock');
  m.unblockSelection({ activitySelectionId: LOCKED_APPS }, 'diet-unlock');
}

const hasBanned = (m: RNDA) => !!m.getFamilyActivitySelectionId(BANNED_APPS);
const BANNED_SHIELD = {
  title: '🚫 {applicationOrDomainDisplayName} isn’t allowed',
  subtitle: 'It’s on your Never allowed list in My Diet.',
  primaryButtonLabel: 'OK',
  iconSystemName: 'nosign',
  backgroundBlurStyle: 2 as const,
};

/** Never allowed apps: kept on the block list all the time, whatever the other locks are doing. */
export function applyBanned(m: RNDA, locked: boolean) {
  if (!hasBanned(m)) return;
  // While "lock every app" is on, the library adds them to the block list and then throws (everything's already
  // blocked); they stay on the list, so they're still blocked once that lock lifts.
  try {
    m.blockSelection({ activitySelectionId: BANNED_APPS }, 'diet-banned');
  } catch {}
  // Never allowed beats Always open: take them off the allowed list too.
  try {
    m.removeSelectionFromWhitelistAndUpdateBlock({ activitySelectionId: BANNED_APPS }, 'diet-banned');
  } catch {}
  // With no lock on, a blocked app shows the default shield: make it say why.
  if (!locked) m.updateShield(BANNED_SHIELD, { primary: { behavior: 'close' } }, 'diet-banned');
}

let lastSig = '';
/** The last sync's outcome, shown on the Phone locks card. */
export const lockStatus: { at: Date | null; error: string | null; locked: boolean } = { at: null, error: null, locked: false };

/** Bring Screen Time in line with the app's data. Safe to call often. */
export async function syncLocks(data: AppData): Promise<void> {
  try {
    await syncLocksInner(data);
    lockStatus.error = null;
  } catch (e) {
    lockStatus.error = e instanceof Error ? e.message : String(e);
    // Even if setting up the schedules failed, still lock or unlock right now.
    try {
      lockNow(data);
    } catch (e2) {
      lockStatus.error += ` · ${e2 instanceof Error ? e2.message : String(e2)}`;
    }
    throw e;
  } finally {
    lockStatus.at = new Date();
  }
}

/** Lock if anything is overdue (showing the most recent one's message), otherwise unlock. */
function lockNow(data: AppData) {
  const m = screenTime();
  if (!m || m.getAuthorizationStatus() !== 2) return;
  const l = data.locks;
  // A connected bike ride isn't interrupted: locks wait and apply as normal when it ends (see rideState).
  const due = l.enabled && !isRideActive() ? overdue(data) : [];
  lockStatus.locked = due.length > 0;
  if (due.length) {
    const { config, actions } = shieldFor(due[due.length - 1]);
    m.updateShield(config, actions, 'diet-sync');
    if (l.mode === 'all') {
      m.unblockSelection({ activitySelectionId: LOCKED_APPS }, 'diet-sync');
      m.enableBlockAllMode('diet-sync');
    } else {
      m.disableBlockAllMode('diet-sync');
      m.blockSelection({ activitySelectionId: LOCKED_APPS }, 'diet-sync');
    }
  } else {
    unlockNow(m);
  }
  applyBanned(m, due.length > 0);
}

async function syncLocksInner(data: AppData): Promise<void> {
  const m = screenTime();
  if (!m || m.getAuthorizationStatus() !== 2) return;
  const l = data.locks;
  const ours = m.getActivities().filter((a) => a.startsWith(PREFIX));
  const checkpoints = l.enabled ? lockCheckpoints(data) : [];
  const nameOf = (c: Checkpoint) => `${PREFIX}${c.id}_${LOCKED_APPS}`;

  // Monitors: one per deadline. Only (re)start them when the schedule itself changes.
  const want = checkpoints.map(nameOf);
  const stale = ours.filter((a) => !want.includes(a));
  if (stale.length) m.stopMonitoring(stale);

  const { on, off } = lockActions(data);
  const tomorrow = startOfTomorrow();
  for (const c of checkpoints) {
    const shieldId = `${SHIELD_ID}_${c.id}`;
    const { config, actions } = shieldFor(c);
    m.updateShieldWithId(config, actions, shieldId);
    m.configureActions({
      activityName: nameOf(c),
      callbackName: 'intervalDidStart',
      // Done today → don't lock again until tomorrow's deadline.
      actions: [{ ...on, shieldId, ...(c.done ? { neverTriggerBefore: c.nextDue ? startOf(c.nextDue) : tomorrow } : {}) }],
    });
    // Unlocking in the background re-blocks the Never allowed apps too (in case they're also in Apps to lock).
    const reban = hasBanned(m) ? [{ type: 'blockSelection', familyActivitySelectionId: BANNED_APPS } as const] : [];
    m.configureActions({ activityName: nameOf(c), callbackName: 'intervalDidEnd', actions: [off, ...reban] });
  }
  // Daytime locks end at 23:59, or just before bedtime so their unlock can't undo the bedtime lock.
  const bed = checkpoints.find((c) => c.end);
  const endOf = (c: Checkpoint) => {
    if (c.end) return c.end;
    if (bed && hmToMin(c.hm) <= hmToMin(bed.hm) - 16) return shiftTime(bed.hm, -1);
    return '23:59';
  };
  const hm = (t: string) => ({ hour: Math.floor(hmToMin(t) / 60), minute: hmToMin(t) % 60 });
  const sig = JSON.stringify([l.mode, checkpoints.map((c) => [c.id, c.hm, endOf(c)])]);
  if (sig !== lastSig || stale.length || want.some((w) => !ours.includes(w))) {
    for (const c of checkpoints) {
      try {
        await m.startMonitoring(nameOf(c), { intervalStart: hm(c.hm), intervalEnd: hm(endOf(c)), repeats: true }, []);
      } catch {}
    }
    lastSig = sig;
  }

  lockNow(data);
}

/** Replace the always-allowed list with the current "allowed_apps" picker selection. */
export function applyAllowedApps() {
  const m = screenTime();
  if (!m) return;
  m.clearWhitelist();
  if (m.getFamilyActivitySelectionId(ALLOWED_APPS)) m.addSelectionToWhitelistAndUpdateBlock({ activitySelectionId: ALLOWED_APPS }, 'diet-allowed');
  else m.refreshManagedSettingsStore();
  // Never allowed beats Always open, even if the same app is picked in both.
  if (hasBanned(m)) {
    try {
      m.removeSelectionFromWhitelistAndUpdateBlock({ activitySelectionId: BANNED_APPS }, 'diet-banned');
    } catch {}
  }
}

/** Picker selections saved for later (see lockGuard.ts), applied once their day comes. */
export function applyPendingSelections(p: LockPending) {
  const m = screenTime();
  if (!m) return;
  if (p.lockedSelection) m.setFamilyActivitySelectionId({ id: LOCKED_APPS, familyActivitySelection: p.lockedSelection });
  if (p.bannedSelection) {
    // Fewer Never allowed apps: drop the old list from the block list, then block the new one.
    m.unblockSelection({ activitySelectionId: BANNED_APPS }, 'diet-banned');
    m.setFamilyActivitySelectionId({ id: BANNED_APPS, familyActivitySelection: p.bannedSelection });
    try {
      m.blockSelection({ activitySelectionId: BANNED_APPS }, 'diet-banned');
    } catch {}
  }
  if (p.allowedSelection) {
    m.setFamilyActivitySelectionId({ id: ALLOWED_APPS, familyActivitySelection: p.allowedSelection });
    applyAllowedApps();
  }
}

/** A throwaway picker id that starts as a copy of `id`'s current selection. */
export function draftSelection(id: string): string {
  const m = screenTime();
  const draft = `${id}_draft_${Date.now()}`;
  const cur = m?.getFamilyActivitySelectionId(id);
  if (m && cur) m.setFamilyActivitySelectionId({ id: draft, familyActivitySelection: cur });
  return draft;
}

/** Forget a draft picker id. */
export function dropSelection(id: string) {
  const m = screenTime();
  if (!m) return;
  const all = (m.userDefaultsGet<Record<string, string>>('familyActivitySelectionIds') ?? {}) as Record<string, string>;
  delete all[id];
  m.userDefaultsSet('familyActivitySelectionIds', all);
}

/**
 * Whether switching `id` to the draft selection would make the locks easier:
 * more Always open apps, or fewer apps to lock.
 */
export function selectionIsEasier(id: string, draft: string): boolean {
  const m = screenTime();
  if (!m) return false;
  const cur = m.getFamilyActivitySelectionId(id);
  const next = m.getFamilyActivitySelectionId(draft);
  const has = (s?: string) => !!s && (() => {
    try {
      const meta = m.activitySelectionMetadata({ activitySelectionToken: s });
      return !!meta && meta.applicationCount + meta.categoryCount + meta.webDomainCount > 0;
    } catch {
      return true;
    }
  })();
  if (id === ALLOWED_APPS) {
    if (!has(next)) return false; // emptied: stricter
    if (!has(cur)) return true; // first apps added: easier
    return !m.isSubsetOf({ activitySelectionToken: next! }, { activitySelectionToken: cur! });
  }
  // apps to lock
  if (!has(cur)) return false;
  if (!has(next)) return true;
  return !m.isSubsetOf({ activitySelectionToken: cur! }, { activitySelectionToken: next! });
}

