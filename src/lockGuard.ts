// Keeps the phone locks from being loosened on impulse. Once Phone locks is on, any change that would make a
// lock easier (turning it off, a later lock time, a lower water goal, more Always open apps…) doesn't apply
// right away: while a lock is active it's refused, otherwise it waits until tomorrow. Stricter changes apply now.
// Runs on every data change (see store.tsx), so it covers every screen and backup restores too.
import { addDays, hmToMin, today } from './calc';
import { overdue } from './locks';
import { AppData, LockPending, PhoneLocks } from './types';

const later = (a: string, b: string) => hmToMin(b) > hmToMin(a);
const sorted = (x: string[]) => [...x].sort();
const sameList = (a: string[], b: string[]) => a.length === b.length && sorted(a).every((x, i) => x === sorted(b)[i]);

/** Apply settings that were waiting for today (or earlier). */
export function applyDuePending(d: AppData, date = today()): AppData {
  const p = d.lockPending;
  if (!p || p.from > date) return d;
  const { allowedSelection, lockedSelection, bannedSelection } = p;
  return {
    ...d,
    locks: { ...d.locks, ...(p.locks ?? {}) },
    reminders: {
      ...d.reminders,
      ...(p.weighStart ? { weighStart: p.weighStart } : {}),
      ...(p.weighEnd ? { weighEnd: p.weighEnd } : {}),
      ...(p.waterTimes ? { waterTimes: p.waterTimes } : {}),
      ...(p.creatineTimes ? { creatineTimes: p.creatineTimes } : {}),
      ...(p.rxTime ? { rxTime: p.rxTime } : {}),
      ...(p.rxStart ? { rxStart: p.rxStart } : {}),
      ...(p.rxOff ? { rx: false } : {}),
    },
    profile: { ...d.profile, ...(p.waterGoalMl ? { waterGoalMl: p.waterGoalMl } : {}) },
    ...(p.workSite ? { workSite: p.workSite, workSiteUsed: true } : {}),
    // Picker selections need the native module: App.tsx applies these, then clears them.
    lockPending: allowedSelection || lockedSelection || bannedSelection ? { from: p.from, allowedSelection, lockedSelection, bannedSelection } : undefined,
  };
}

type Split = { now: Partial<PhoneLocks>; wait: Partial<PhoneLocks> };

/** Which lock-setting changes are easier (wait) and which are stricter or neutral (now). */
function splitLocks(a: PhoneLocks, b: PhoneLocks): Split {
  const now: Partial<PhoneLocks> = {};
  const wait: Partial<PhoneLocks> = {};
  const put = <K extends keyof PhoneLocks>(k: K, easier: boolean) => {
    if (a[k] === b[k]) return;
    (easier ? wait : now)[k] = b[k];
  };
  put('enabled', a.enabled && !b.enabled);
  put('water', a.water && !b.water);
  put('weigh', a.weigh && !b.weigh);
  put('repsMorning', a.repsMorning && !b.repsMorning);
  put('repsEvening', a.repsEvening && !b.repsEvening);
  put('creatine', a.creatine && !b.creatine);
  put('rx', a.rx && !b.rx);
  put('budget', a.budget && !b.budget);
  put('fifteen', a.fifteen && !b.fifteen);
  put('forearms', !!a.forearms && !b.forearms);
  put('forearmsHidden', !a.forearmsHidden && !!b.forearmsHidden); // hiding turns its lock off
  put('abs', !!a.abs && !b.abs);
  put('bike', !!a.bike && !b.bike);
  put('bikeTime', later(a.bikeTime ?? '16:30', b.bikeTime ?? '16:30'));
  put('absStart', !!a.absStart && (b.absStart ?? '') > a.absStart);
  put('forearmsTime', later(a.forearmsTime ?? '17:00', b.forearmsTime ?? '17:00'));
  put('forearmsDays', (a.forearmsDays ?? [0, 2, 4]).some((d) => !(b.forearmsDays ?? [0, 2, 4]).includes(d)));
  put('fifteenEarly', later(a.fifteenEarly, b.fifteenEarly));
  put('fifteenLate', later(a.fifteenLate, b.fifteenLate));
  put('fifteenFrom', b.fifteenFrom > a.fifteenFrom);
  // Moving a day from the late time to the early one is stricter; the other way round is easier.
  put('fifteenEarlyDays', a.fifteenEarlyDays.some((d) => !b.fifteenEarlyDays.includes(d)));
  put('sportsWeek', !!a.sportsWeek && !b.sportsWeek);
  put('sportsWeekTime', later(a.sportsWeekTime ?? '08:00', b.sportsWeekTime ?? '08:00'));
  put('walk', !!a.walk && !b.walk);
  put('walkTime', later(a.walkTime ?? '14:00', b.walkTime ?? '14:00'));
  put('walkSteps', (b.walkSteps ?? 5000) < (a.walkSteps ?? 5000));
  put('bedtime', a.bedtime && !b.bedtime);
  // A night off added is easier; one taken away is stricter.
  put('bedOffNights', (b.bedOffNights ?? []).some((n) => !(a.bedOffNights ?? []).includes(n)));
  // Bedtime times: a later start or an earlier end is easier. Times before noon count as after midnight.
  const night = (t: string) => (hmToMin(t) < 720 ? hmToMin(t) + 1440 : hmToMin(t));
  put('bedStart', night(b.bedStart) > night(a.bedStart));
  put('bedEnd', night(b.bedEnd) < night(a.bedEnd));
  put('waterGraceMin', b.waterGraceMin > a.waterGraceMin);
  put('repsEveningTime', later(a.repsEveningTime, b.repsEveningTime));
  put('mode', a.mode === 'all' && b.mode === 'chosen');
  return { now, wait };
}

const stamp = (text: string) => ({ at: Date.now(), text });

/** Hold back changes that would loosen the locks. `prev` is the data before the change, `next` after it. */
export function guardLocks(prevRaw: AppData, nextRaw: AppData, date = today()): AppData {
  const prev = applyDuePending(prevRaw, date);
  const next = applyDuePending(nextRaw, date);
  if (!prev.locks.enabled) return { ...next, workSiteUsed: !!(next.workSiteUsed || prev.workSiteUsed || next.workSite) }; // not committed yet: anything goes

  const l = prev.locks;
  const { now, wait } = splitLocks(prev.locks, next.locks);
  const pending: Omit<LockPending, 'from'> = {};
  if (Object.keys(wait).length) pending.locks = wait;
  const r0 = prev.reminders;
  const r1 = next.reminders;
  const reminders = { ...r1 };
  if (l.repsMorning && r1.weighStart !== r0.weighStart && later(r0.weighStart, r1.weighStart)) {
    pending.weighStart = r1.weighStart;
    reminders.weighStart = r0.weighStart;
  }
  if (l.weigh && r1.weighEnd !== r0.weighEnd && later(r0.weighEnd, r1.weighEnd)) {
    pending.weighEnd = r1.weighEnd;
    reminders.weighEnd = r0.weighEnd;
  }
  if (l.water && !sameList(r0.waterTimes, r1.waterTimes)) {
    const a = sorted(r0.waterTimes);
    const b = sorted(r1.waterTimes);
    const stricter = a.length === b.length && b.every((x, i) => !later(a[i], x));
    if (!stricter) {
      pending.waterTimes = r1.waterTimes;
      reminders.waterTimes = r0.waterTimes;
    }
  }
  if (l.creatine && !sameList(r0.creatineTimes, r1.creatineTimes)) {
    const a = sorted(r0.creatineTimes);
    const b = sorted(r1.creatineTimes);
    if (!(a.length === b.length && b.every((x, i) => !later(a[i], x)))) {
      pending.creatineTimes = r1.creatineTimes;
      reminders.creatineTimes = r0.creatineTimes;
    }
  }
  if (l.rx && r0.rx) {
    if (!r1.rx) {
      pending.rxOff = true;
      reminders.rx = true;
    }
    if (r1.rxTime !== r0.rxTime && later(r0.rxTime, r1.rxTime)) {
      pending.rxTime = r1.rxTime;
      reminders.rxTime = r0.rxTime;
    }
    if (r1.rxStart !== r0.rxStart) {
      pending.rxStart = r1.rxStart;
      reminders.rxStart = r0.rxStart;
    }
  }
  let waterGoalMl = next.profile.waterGoalMl;
  if (l.water && waterGoalMl < prev.profile.waterGoalMl) {
    pending.waterGoalMl = waterGoalMl;
    waterGoalMl = prev.profile.waterGoalMl;
  }

  // Work site: removing it applies now. The very first one applies now too (unless a lock is on);
  // after that a new site waits until tomorrow, so it can't be swapped for something else on impulse.
  let workSite = next.workSite ?? '';
  if (workSite && workSite !== (prev.workSite ?? '') && (prev.workSiteUsed || overdue(prev).length)) {
    pending.workSite = workSite;
    workSite = prev.workSite ?? '';
  }
  const workSiteUsed = !!(next.workSiteUsed || prev.workSiteUsed || workSite);

  if (!Object.keys(pending).length) return { ...next, workSiteUsed };

  const held: AppData = {
    ...next,
    locks: { ...prev.locks, ...now },
    reminders,
    profile: { ...next.profile, waterGoalMl },
    workSite,
    workSiteUsed,
  };
  if (overdue(prev).length) {
    return { ...held, lockPending: prev.lockPending, lockNotice: stamp('A lock is on right now, so you can’t make the locks easier. Finish what’s due first.') };
  }
  const tomorrow = addDays(date, 1);
  const merged: LockPending = { ...(prev.lockPending ?? {}), ...pending, locks: { ...(prev.lockPending?.locks ?? {}), ...(pending.locks ?? {}) }, from: tomorrow };
  return { ...held, lockPending: merged, lockNotice: stamp('That makes your locks easier, so it starts tomorrow. Today’s locks stay as they are.') };
}

/** Whether the guard is holding anything for tomorrow, for display. */
export function pendingSummary(d: AppData): string[] {
  const p = d.lockPending;
  if (!p) return [];
  const out: string[] = [];
  if (p.locks?.enabled === false) out.push('Phone locks off');
  if (p.locks?.water === false) out.push('water lock off');
  if (p.locks?.weigh === false) out.push('weigh-in lock off');
  if (p.locks?.repsMorning === false) out.push('morning reps lock off');
  if (p.locks?.repsEvening === false) out.push('reps finished lock off');
  if (p.locks?.creatine === false) out.push('creatine lock off');
  if (p.locks?.bedtime === false) out.push('bedtime lock off');
  if (p.locks?.bedOffNights) out.push('new bedtime nights off');
  if (p.locks?.sportsWeek === false) out.push('Monday sports lock off');
  if (p.locks?.sportsWeekTime) out.push(`Monday sports lock at ${p.locks.sportsWeekTime}`);
  if (p.locks?.walk === false) out.push('walk lock off');
  if (p.locks?.walkTime) out.push(`walk lock at ${p.locks.walkTime}`);
  if (p.locks?.walkSteps !== undefined) out.push(`walk lock at ${p.locks.walkSteps.toLocaleString()} steps`);
  if (p.locks?.bedStart) out.push(`bedtime from ${p.locks.bedStart}`);
  if (p.locks?.bedEnd) out.push(`bedtime until ${p.locks.bedEnd}`);
  if (p.creatineTimes) out.push('new creatine times');
  if (p.locks?.rx === false) out.push('prescription lock off');
  if (p.locks?.budget === false) out.push('budget lock off');
  if (p.locks?.fifteen === false) out.push('15-minute workout lock off');
  if (p.locks?.forearms === false) out.push('Forearms lock off');
  if (p.locks?.forearmsHidden) out.push('Forearms hidden');
  if (p.locks?.abs === false) out.push('Abs locks off');
  if (p.locks?.bike === false) out.push('Bike lock off');
  if (p.locks?.bikeTime) out.push(`Bike lock at ${p.locks.bikeTime}`);
  if (p.locks?.absStart) out.push(`Abs program starting ${p.locks.absStart}`);
  if (p.locks?.forearmsTime) out.push(`Forearms lock at ${p.locks.forearmsTime}`);
  if (p.locks?.forearmsDays) out.push('fewer Forearms days');
  if (p.locks?.fifteenEarly || p.locks?.fifteenLate || p.locks?.fifteenEarlyDays) out.push('later 15-minute workout lock');
  if (p.rxOff) out.push('prescription off');
  if (p.rxTime) out.push(`prescription at ${p.rxTime}`);
  if (p.rxStart) out.push('new prescription days');
  if (p.locks?.waterGraceMin !== undefined) out.push(`water grace ${p.locks.waterGraceMin} min`);
  if (p.locks?.repsEveningTime) out.push(`reps lock at ${p.locks.repsEveningTime}`);
  if (p.locks?.mode) out.push('lock only apps I pick');
  if (p.weighStart) out.push(`weigh-ins from ${p.weighStart}`);
  if (p.weighEnd) out.push(`weigh-ins until ${p.weighEnd}`);
  if (p.waterTimes) out.push('new water times');
  if (p.waterGoalMl) out.push('lower water goal');
  if (p.allowedSelection) out.push('new Always open apps');
  if (p.lockedSelection) out.push('fewer apps to lock');
  if (p.bannedSelection) out.push('fewer Never allowed apps');
  if (p.workSite) out.push(`work site ${p.workSite.replace(/^https?:\/\//, '')}`);
  return out;
}
