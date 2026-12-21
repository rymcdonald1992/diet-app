// Phone locks (Screen Time). From a deadline until the task is logged, other apps are shielded:
// - Water: at each water reminder time (+ a grace period) until that portion is logged.
// - Weigh-in: at the end of the weigh-in window until today's weight is logged.
// Each deadline is a repeating DeviceActivity schedule (deadline → 23:59). Its start runs inside the
// ActivityMonitor extension, so the lock kicks in even when the app is closed. When a task is logged the
// app unlocks right away and tells that schedule not to fire again before tomorrow.
import { Platform } from 'react-native';
import { addDays, hmToMin, shiftTime, today } from './calc';
import { weighedOn } from './tasks';
import { AppData } from './types';
import { waterDrunk, waterServingMl } from './water';

export const LOCKED_APPS = 'locked_apps'; // picker selection: apps to lock ('chosen' mode)
export const ALLOWED_APPS = 'allowed_apps'; // picker selection: apps that always stay open
const SHIELD_ID = 'diet_lock';
const PREFIX = 'dietlock_';

export type Checkpoint = {
  id: string;
  hm: string;
  emoji: string;
  label: string;
  done: boolean;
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
      // Never wrap past midnight: a late reminder just locks at 23:30.
      out.push({
        id: `water${n + 1}`,
        hm: hmToMin(at) < hmToMin(hm) ? '23:30' : at,
        emoji: '💧',
        label: `Water ${n + 1} of ${times.length}`,
        done: drunk >= (n + 1) * serving - 1,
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
    });
  return out.sort((a, b) => hmToMin(a.hm) - hmToMin(b.hm));
}

/** The checkpoints that are past their deadline and not done yet (what's locking the phone now). */
export function overdue(data: AppData, now = new Date()): Checkpoint[] {
  const mins = now.getHours() * 60 + now.getMinutes();
  return lockCheckpoints(data).filter((c) => !c.done && hmToMin(c.hm) <= mins);
}

// ---- native side ---------------------------------------------------------------------------------

type RNDA = typeof import('react-native-device-activity');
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

const startOfTomorrow = () => {
  const [y, mo, d] = addDays(today(), 1).split('-').map(Number);
  return new Date(y, mo - 1, d);
};

function shieldText(data: AppData): { title: string; subtitle: string } {
  const due = overdue(data);
  const what = due.length ? due.map((c) => c.label.toLowerCase()).join(' and ') : 'today’s task';
  const water = due.some((c) => c.id.startsWith('water'));
  return {
    title: water ? '💧 Drink water first' : due.length ? '⚖️ Weigh in first' : '🔒 Locked by My Diet',
    subtitle: `Log ${what} in My Diet and everything unlocks.`,
  };
}

const lockActions = (data: AppData) =>
  data.locks.mode === 'all'
    ? {
        on: { type: 'enableBlockAllMode', shieldId: SHIELD_ID } as const,
        off: { type: 'disableBlockAllMode' } as const,
      }
    : {
        on: {
          type: 'blockSelection',
          familyActivitySelectionId: LOCKED_APPS,
          shieldId: SHIELD_ID,
        } as const,
        off: {
          type: 'unblockSelection',
          familyActivitySelectionId: LOCKED_APPS,
        } as const,
      };

function unlockNow(m: RNDA) {
  m.disableBlockAllMode('diet-unlock');
  m.unblockSelection({ activitySelectionId: LOCKED_APPS }, 'diet-unlock');
}

let lastSig = '';

/** Bring Screen Time in line with the app's data. Safe to call often. */
export async function syncLocks(data: AppData): Promise<void> {
  const m = screenTime();
  if (!m || m.getAuthorizationStatus() !== 2) return;
  const l = data.locks;
  const ours = m.getActivities().filter((a) => a.startsWith(PREFIX));
  const checkpoints = l.enabled ? lockCheckpoints(data) : [];

  // Monitors: one per deadline. Only (re)start them when the schedule itself changes.
  const want = checkpoints.map((c) => `${PREFIX}${c.id}_${LOCKED_APPS}`);
  const stale = ours.filter((a) => !want.includes(a));
  if (stale.length) m.stopMonitoring(stale);

  const { on, off } = lockActions(data);
  const tomorrow = startOfTomorrow();
  for (const c of checkpoints) {
    const name = `${PREFIX}${c.id}_${LOCKED_APPS}`;
    m.configureActions({
      activityName: name,
      callbackName: 'intervalDidStart',
      // Done today → don't lock again until tomorrow's deadline.
      actions: [{ ...on, ...(c.done ? { neverTriggerBefore: tomorrow } : {}) }],
    });
    m.configureActions({
      activityName: name,
      callbackName: 'intervalDidEnd',
      actions: [off],
    });
  }
  const sig = JSON.stringify([l.mode, checkpoints.map((c) => [c.id, c.hm])]);
  if (sig !== lastSig || stale.length || want.some((w) => !ours.includes(w))) {
    for (const c of checkpoints) {
      const { hour, minute } = {
        hour: Math.floor(hmToMin(c.hm) / 60),
        minute: hmToMin(c.hm) % 60,
      };
      const name = `${PREFIX}${c.id}_${LOCKED_APPS}`;
      try {
        await m.startMonitoring(
          name,
          {
            intervalStart: { hour, minute },
            intervalEnd: { hour: 23, minute: 59 },
            repeats: true,
          },
          [],
        );
      } catch {}
    }
    lastSig = sig;
  }

  // Shield screen shown on a locked app. Its button sends a notification that opens My Diet.
  const text = shieldText(data);
  const config = {
    title: text.title,
    subtitle: text.subtitle,
    primaryButtonLabel: 'Open My Diet',
    secondaryButtonLabel: 'OK',
    iconSystemName: 'drop.fill',
    backgroundBlurStyle: 2 as const, // UIBlurEffectStyle.dark
  };
  const actions: import('react-native-device-activity').ShieldActions = {
    primary: {
      type: 'sendNotification',
      payload: {
        title: text.title,
        body: 'Tap to open My Diet and log it.',
        sound: 'default',
        userInfo: { open: 'today' },
      },
      behavior: 'defer' as const,
    },
    secondary: { behavior: 'close' as const },
  };
  m.updateShield(config, actions, 'diet-sync'); // used when the app locks right away
  m.updateShieldWithId(config, actions, SHIELD_ID); // used when a deadline locks from the extension

  // Right now: lock if anything is overdue, otherwise unlock.
  if (l.enabled && overdue(data).length) {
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
}

/** Replace the always-allowed list with the current "allowed_apps" picker selection. */
export function applyAllowedApps() {
  const m = screenTime();
  if (!m) return;
  m.clearWhitelist();
  if (m.getFamilyActivitySelectionId(ALLOWED_APPS))
    m.addSelectionToWhitelistAndUpdateBlock({ activitySelectionId: ALLOWED_APPS }, 'diet-allowed');
  else m.refreshManagedSettingsStore();
}
