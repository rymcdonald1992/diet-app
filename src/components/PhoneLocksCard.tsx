// Phone locks settings (Reminders tab): Screen Time permission, which apps lock, which stay open, and what unlocks them.
import React, { useEffect, useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { addDays, fmtHM, fmtWater, hmToMin, shiftTime, today, WEEKDAYS } from '../calc';
import { ALLOWED_APPS, applyAllowedApps, applyBanned, BANNED_APPS, draftSelection, dropSelection, LOCKED_APPS, lockCheckpoints, lockStatus, overdue, screenTime, selectionIsEasier, syncLocks } from '../locks';
import { pendingSummary } from '../lockGuard';
import { waterDrunk, waterServingMl } from '../water';
import { useStore } from '../store';
import { PhoneLocks } from '../types';
import { Button, C, Card, Row, Segmented, Stepper, Sub } from './ui';

type Picking = null | { id: typeof LOCKED_APPS | typeof ALLOWED_APPS | typeof BANNED_APPS; draft: string };

/** What Screen Time is blocking right now (read back from its saved block list), to check Never allowed. */
function blockStatus(): string {
  const m = screenTime();
  if (!m) return '';
  try {
    const all = !!m.userDefaultsGet('isBlockingAll');
    const meta = m.activitySelectionMetadata({ currentBlocklist: true });
    const n = meta ? meta.applicationCount + meta.categoryCount : 0;
    return all ? 'Blocked now: every app (a lock is on).' : n ? `Blocked now: ${meta!.applicationCount} app(s), ${meta!.categoryCount} categor${meta!.categoryCount === 1 ? 'y' : 'ies'}.` : 'Blocked now: nothing. Tap Block now.';
  } catch (e) {
    return `Couldn’t read the block list (${e instanceof Error ? e.message : String(e)}).`;
  }
}

const BANNED_GRACE_MS = 15 * 60 * 1000;

function countLabel(id: string, none: string): string {
  const m = screenTime();
  if (!m || !m.getFamilyActivitySelectionId(id)) return none;
  try {
    const meta = m.activitySelectionMetadata({ activitySelectionId: id });
    if (!meta) return none;
    const parts = [
      meta.categoryCount ? `${meta.categoryCount} categor${meta.categoryCount === 1 ? 'y' : 'ies'}` : '',
      meta.applicationCount ? `${meta.applicationCount} app${meta.applicationCount === 1 ? '' : 's'}` : '',
      meta.webDomainCount ? `${meta.webDomainCount} site${meta.webDomainCount === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    return parts.length ? parts.join(', ') : none;
  } catch {
    return none;
  }
}

export default function PhoneLocksCard() {
  const { data, update } = useStore();
  const l = data.locks;
  const set = (p: Partial<PhoneLocks>) => update((d) => ({ ...d, locks: { ...d.locks, ...p } }));
  const m = screenTime();
  const [status, setStatus] = useState(() => (m ? m.getAuthorizationStatus() : 0));
  const [picking, setPicking] = useState<Picking>(null);
  const [, bump] = useState(0); // re-read picker counts after a pick

  useEffect(() => {
    if (!m) return;
    const sub = m.onAuthorizationStatusChange((e) => setStatus(e.authorizationStatus));
    return () => sub.remove();
  }, [m]);

  const header = (
    <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>🔒 Phone locks</Text>
        <Sub>Lock your other apps until you’ve logged your water, weigh-in or daily reps.</Sub>
      </View>
      {m && status === 2 && <Switch value={l.enabled} onValueChange={(v) => set({ enabled: v })} trackColor={{ true: C.primary }} />}
    </Row>
  );

  if (!m) {
    return (
      <Card>
        {header}
        <Sub>Needs the newest TestFlight build of the app. Install it, then this switch shows up here.</Sub>
      </Card>
    );
  }

  if (status !== 2) {
    const ask = async () => {
      try {
        await m.requestAuthorization('individual');
      } catch {}
      const s = m.getAuthorizationStatus();
      setStatus(s);
      if (s !== 2) Alert.alert('Screen Time not allowed', 'Turn it on in Settings → Screen Time → Apps With Screen Time Access → My Diet.');
    };
    return (
      <Card>
        {header}
        <Sub style={{ marginBottom: 10 }}>
          Uses Apple’s Screen Time. My Diet never sees which apps you use: you pick them in Apple’s own list. You can always turn it off in
          Settings → Screen Time.
        </Sub>
        <Button small title="Allow Screen Time" onPress={ask} style={{ alignSelf: 'flex-start' }} />
      </Card>
    );
  }

  const checkpoints = lockCheckpoints(data);
  const due = overdue(data);
  const allowed = countLabel(ALLOWED_APPS, 'None yet');
  const locked = countLabel(LOCKED_APPS, 'None yet');
  const banned = countLabel(BANNED_APPS, 'None');
  const Picker = picking ? m.DeviceActivitySelectionSheetViewPersisted : null;

  const startPicking = (id: typeof LOCKED_APPS | typeof ALLOWED_APPS | typeof BANNED_APPS) => setPicking({ id, draft: draftSelection(id) });
  // Picks go to a draft first. Stricter picks (fewer Always open apps, more apps to lock) apply now; easier ones
  // are refused while a lock is on, and otherwise wait until tomorrow (same rule as the other lock settings).
  const donePicking = () => {
    if (!picking) return;
    const { id, draft } = picking;
    setPicking(null);
    const sel = m.getFamilyActivitySelectionId(draft);
    // Never allowed is add-only: removing apps is refused, except within 15 minutes of the last change (to fix a
    // mistaken pick). Adding apps always applies right away.
    if (id === BANNED_APPS) {
      // iPhone's picker only lists installed apps, so a deleted app is missing from what it hands back. New picks are
      // therefore merged into the saved list rather than replacing it: every app ever added stays on it (and stays
      // blocked if it's reinstalled). Only within 15 minutes of the last change can a mistaken pick be taken off.
      const removing = selectionIsEasier(id, draft);
      const grace = Date.now() - (data.bannedChangedAt ?? 0) < BANNED_GRACE_MS;
      const had = !!m.getFamilyActivitySelectionId(BANNED_APPS);
      let changed = false;
      if (removing && grace && sel) {
        m.unblockSelection({ activitySelectionId: BANNED_APPS }, 'diet-banned');
        m.setFamilyActivitySelectionId({ id, familyActivitySelection: sel });
        changed = true;
      } else if (!had && sel) {
        m.setFamilyActivitySelectionId({ id, familyActivitySelection: sel });
        changed = true;
      } else if (had) {
        try {
          const before = m.getFamilyActivitySelectionId(BANNED_APPS);
          m.union({ activitySelectionId: BANNED_APPS }, { activitySelectionId: draft }, { persistAsActivitySelectionId: BANNED_APPS });
          changed = m.getFamilyActivitySelectionId(BANNED_APPS) !== before;
        } catch {
          // Couldn't merge: keep the saved list as it is rather than risk losing apps on it.
        }
        if (removing)
          Alert.alert('🚫 Never allowed', 'Apps already on this list stay on it for good, including ones you’ve deleted. New picks were added.');
      }
      if (changed) {
        applyBanned(m, due.length > 0);
        update((d) => ({ ...d, bannedChangedAt: Date.now() }));
        syncLocks(data).catch(() => {});
      }
      dropSelection(draft);
      bump((n) => n + 1);
      return;
    }
    const easier = l.enabled && selectionIsEasier(id, draft);
    if (!easier) {
      if (sel) m.setFamilyActivitySelectionId({ id, familyActivitySelection: sel });
      if (id === ALLOWED_APPS) applyAllowedApps();
      syncLocks(data).catch(() => {});
    } else if (due.length) {
      Alert.alert('🔒 Phone locks', 'A lock is on right now, so you can’t make the locks easier. Finish what’s due first.');
    } else if (sel) {
      const key = id === ALLOWED_APPS ? 'allowedSelection' : 'lockedSelection';
      update((d) => ({ ...d, lockPending: { ...(d.lockPending ?? {}), [key]: sel, from: addDays(today(), 1) } }));
      Alert.alert('🔒 Phone locks', 'That makes your locks easier, so it starts tomorrow. Today’s locks stay as they are.');
    }
    dropSelection(draft);
    bump((n) => n + 1);
  };
  const waiting = pendingSummary(data);

  return (
    <Card>
      {header}
      {l.enabled && due.length > 0 && (
        <Text style={{ color: C.danger, fontWeight: '700', marginBottom: 6 }}>Locked now: log {due.map((c) => c.label.toLowerCase()).join(' and ')} to unlock.</Text>
      )}

      {l.enabled && (
        <Sub style={{ marginBottom: 6 }}>
          🔐 Making the locks easier (turning them off, more Always open apps, later times) can’t happen while a lock is on, and otherwise
          starts tomorrow. Stricter changes apply right away.
        </Sub>
      )}
      {waiting.length > 0 && (
        <Text style={{ color: C.sub, fontSize: 13, marginBottom: 6 }}>⏳ Starting tomorrow: {waiting.join(', ')}</Text>
      )}

      <Text style={{ color: C.text, fontSize: 15, marginTop: 4, marginBottom: 6 }}>What gets locked</Text>
      <Segmented
        options={[
          { value: 'all', label: 'Every app' },
          { value: 'chosen', label: 'Apps I pick' },
        ]}
        value={l.mode}
        onChange={(v) => set({ mode: v as PhoneLocks['mode'] })}
      />
      {l.mode === 'chosen' && (
        <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
          <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>Apps to lock: {locked}</Text>
          <Button small kind="ghost" title="Choose" onPress={() => startPicking(LOCKED_APPS)} />
        </Row>
      )}
      <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
        <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>Always open: {allowed}</Text>
        <Button small kind="ghost" title="Choose" onPress={() => startPicking(ALLOWED_APPS)} />
      </Row>
      <Sub>
        {l.mode === 'all'
          ? 'Add My Diet and Strengthside here (plus anything you need, like Messages, Maps or Clock for alarms). Phone calls and Settings always work.'
          : 'Apps you add here stay open even if they’re in a category you locked.'}
      </Sub>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 8, marginTop: 4 }}>
        <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>🚫 Never allowed: {banned}</Text>
        <Button small kind="ghost" title="Choose" onPress={() => startPicking(BANNED_APPS)} />
      </Row>
      <Sub>Blocked all day, every day, even with no lock on (e.g. Uber Eats). You can add apps any time but never remove them (except within 15 minutes, to fix a mistake). It wins over Always open.</Sub>
      {banned !== 'None' ? (
        <Row style={{ justifyContent: 'space-between', paddingTop: 6 }}>
          <Sub style={{ flex: 1 }}>{blockStatus()}</Sub>
          <Button
            small
            kind="ghost"
            title="Block now"
            onPress={() => {
              applyBanned(m, due.length > 0);
              m.refreshManagedSettingsStore();
              bump((n) => n + 1);
              Alert.alert('🚫 Never allowed', `${blockStatus()}\n\nTry opening the app now.`);
            }}
          />
        </Row>
      ) : null}

      <Text style={{ color: C.text, fontSize: 15, marginTop: 12, marginBottom: 4 }}>What unlocks them</Text>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
        <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>💧 Water, at each water reminder</Text>
        <Switch value={l.water} onValueChange={(v) => set({ water: v })} trackColor={{ true: C.primary }} />
      </Row>
      {l.water && (
        <>
          <Text style={{ color: C.text, fontSize: 14, marginBottom: 6 }}>Lock this long after a water reminder if it isn’t logged</Text>
          <Segmented
            options={[0, 15, 30, 60].map((v) => ({ value: v, label: v === 0 ? 'Right away' : `${v} min` }))}
            value={l.waterGraceMin}
            onChange={(v) => set({ waterGraceMin: v })}
          />
        </>
      )}
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>⚖️ Weigh-in, by {fmtHM(data.reminders.weighEnd)}</Text>
        <Switch value={l.weigh} onValueChange={(v) => set({ weigh: v })} trackColor={{ true: C.primary }} />
      </Row>

      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>🌙 Bedtime</Text>
          <Sub>Everything but your Always open apps, from {fmtHM(l.bedStart)} to {fmtHM(l.bedEnd)}. Nothing unlocks it early.</Sub>
        </View>
        <Switch value={l.bedtime} onValueChange={(v) => set({ bedtime: v })} trackColor={{ true: C.primary }} />
      </Row>
      {l.bedtime && (
        <>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
            <Text style={{ color: C.text, fontSize: 14 }}>Locks at</Text>
            <Stepper
              label={fmtHM(l.bedStart)}
              onMinus={() => hmToMin(l.bedStart) > 20 * 60 && set({ bedStart: shiftTime(l.bedStart, -30) })}
              onPlus={() => hmToMin(l.bedStart) < 23 * 60 + 30 && set({ bedStart: shiftTime(l.bedStart, 30) })}
            />
          </Row>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
            <Text style={{ color: C.text, fontSize: 14 }}>Unlocks at</Text>
            <Stepper
              label={fmtHM(l.bedEnd)}
              onMinus={() => hmToMin(l.bedEnd) > 4 * 60 && set({ bedEnd: shiftTime(l.bedEnd, -30) })}
              onPlus={() => hmToMin(l.bedEnd) < 9 * 60 && set({ bedEnd: shiftTime(l.bedEnd, 30) })}
            />
          </Row>
          <Text style={{ color: C.text, fontSize: 14, marginTop: 4 }}>Nights off (tap to switch)</Text>
          <Row style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {WEEKDAYS.map((name, n) => {
              const off = (l.bedOffNights ?? []).includes(n);
              return (
                <Button
                  key={n}
                  small
                  kind={off ? 'primary' : 'ghost'}
                  title={`${name.slice(0, 3)}${off ? ' off' : ''}`}
                  onPress={() => set({ bedOffNights: off ? (l.bedOffNights ?? []).filter((x) => x !== n) : [...(l.bedOffNights ?? []), n].sort() })}
                />
              );
            })}
          </Row>
          <Sub style={{ marginTop: 4 }}>
            {(l.bedOffNights ?? []).length
              ? `No bedtime lock on ${(l.bedOffNights ?? []).map((n) => WEEKDAYS[n]).join(', ')} night${(l.bedOffNights ?? []).length > 1 ? 's' : ''} (until the next morning). Open My Diet once that day so it skips.`
              : 'Every night. Pick a night (e.g. Sat) to skip it.'}
          </Sub>
        </>
      )}
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>💊 Creatine</Text>
          <Sub>
            At {[...data.reminders.creatineTimes].sort().map(fmtHM).join(' and ')} until that 5 g dose is ticked off (times are in the Creatine card)
          </Sub>
        </View>
        <Switch value={l.creatine} onValueChange={(v) => set({ creatine: v })} trackColor={{ true: C.primary }} />
      </Row>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>💳 Budget screenshots</Text>
          <Sub>At 6:30 PM until today’s screenshots are uploaded on the Budget tab; a missed day also locks the next morning. Add your Amex, RBC and Wealthsimple apps to Always open so you can take the screenshots.</Sub>
        </View>
        <Switch value={l.budget} onValueChange={(v) => set({ budget: v })} trackColor={{ true: C.primary }} />
      </Row>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>⏱️ 15-minute workout</Text>
          <Sub>
            {fmtHM(l.fifteenEarly)} on {(l.fifteenEarlyDays ?? []).slice().sort().map((d) => WEEKDAYS[d].slice(0, 3)).join(', ') || 'no days'}, {fmtHM(l.fifteenLate)} on the other days, until every set has its weight and reps filled in and you tap Done for today on the 15 tab
            {data.program ? '' : ' (starts once your program is loaded)'}
          </Sub>
        </View>
        <Switch value={l.fifteen} onValueChange={(v) => set({ fifteen: v })} trackColor={{ true: C.primary }} />
      </Row>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>📅 Monday sports plan</Text>
          <Sub>Mondays at {fmtHM(l.sportsWeekTime ?? '08:00')}, until this week’s sports are in your Sports calendar (Me tab) or you tap No sports this week</Sub>
        </View>
        <Switch value={!!l.sportsWeek} onValueChange={(v) => set({ sportsWeek: v })} trackColor={{ true: C.primary }} />
      </Row>
      {l.sportsWeek ? (
        <Row style={{ justifyContent: 'space-between', paddingVertical: 4, paddingLeft: 12 }}>
          <Text style={{ color: C.text, fontSize: 14 }}>Locks at</Text>
          <Stepper
            label={fmtHM(l.sportsWeekTime ?? '08:00')}
            onMinus={() => hmToMin(l.sportsWeekTime ?? '08:00') > 5 * 60 && set({ sportsWeekTime: shiftTime(l.sportsWeekTime ?? '08:00', -30) })}
            onPlus={() => hmToMin(l.sportsWeekTime ?? '08:00') < 20 * 60 && set({ sportsWeekTime: shiftTime(l.sportsWeekTime ?? '08:00', 30) })}
          />
        </Row>
      ) : null}
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>🚶 Walk</Text>
          <Sub>
            On days with no sport in your Sports calendar or Workouts: at {fmtHM(l.walkTime ?? '14:00')}, until you’re at {(l.walkSteps ?? 5000).toLocaleString()} steps for the day
          </Sub>
        </View>
        <Switch value={!!l.walk} onValueChange={(v) => set({ walk: v })} trackColor={{ true: C.primary }} />
      </Row>
      {l.walk ? (
        <>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 4, paddingLeft: 12 }}>
            <Text style={{ color: C.text, fontSize: 14 }}>Locks at</Text>
            <Stepper
              label={fmtHM(l.walkTime ?? '14:00')}
              onMinus={() => hmToMin(l.walkTime ?? '14:00') > 10 * 60 && set({ walkTime: shiftTime(l.walkTime ?? '14:00', -30) })}
              onPlus={() => hmToMin(l.walkTime ?? '14:00') < 19 * 60 && set({ walkTime: shiftTime(l.walkTime ?? '14:00', 30) })}
            />
          </Row>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 4, paddingLeft: 12 }}>
            <Text style={{ color: C.text, fontSize: 14 }}>Steps to unlock</Text>
            <Stepper
              label={(l.walkSteps ?? 5000).toLocaleString()}
              onMinus={() => (l.walkSteps ?? 5000) > 1000 && set({ walkSteps: (l.walkSteps ?? 5000) - 500 })}
              onPlus={() => (l.walkSteps ?? 5000) < 20000 && set({ walkSteps: (l.walkSteps ?? 5000) + 500 })}
            />
          </Row>
        </>
      ) : null}
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>🔥 Abs</Text>
          <Sub>12:00 PM on trigger days (Thu, Fri, Sun, Mon) and 5:00 PM on Wed and Sat, until that day’s session is logged. None on Tuesdays. Start date is on the Abs tab.</Sub>
        </View>
        <Switch value={!!l.abs} onValueChange={(v) => set({ abs: v })} trackColor={{ true: C.primary }} />
      </Row>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>🚴 Bike</Text>
          <Sub>4:30 PM on Tue (4×4), Fri (Rip) and Sun (300 calories), until a ride of 10+ minutes is in Apple Health (saved from the iPad, or recorded on your Watch).</Sub>
        </View>
        <Switch value={!!l.bike} onValueChange={(v) => set({ bike: v })} trackColor={{ true: C.primary }} />
      </Row>
      {l.forearmsHidden ? null : (
        <>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>🦾 Forearms</Text>
          <Sub>
            {fmtHM(l.forearmsTime ?? '17:00')} on {(l.forearmsDays ?? [0, 2, 4]).slice().sort().map((d) => WEEKDAYS[d].slice(0, 3)).join(', ') || 'no days'}, until that day’s
            session is done on the Forearms tab
          </Sub>
        </View>
        <Switch value={!!l.forearms} onValueChange={(v) => set({ forearms: v })} trackColor={{ true: C.primary }} />
      </Row>
      {l.forearms ? (
        <Row style={{ justifyContent: 'space-between', paddingVertical: 4, paddingLeft: 12 }}>
          <Text style={{ color: C.text, fontSize: 14 }}>Locks at</Text>
          <Stepper
            label={fmtHM(l.forearmsTime ?? '17:00')}
            onMinus={() => hmToMin(l.forearmsTime ?? '17:00') > 10 * 60 && set({ forearmsTime: shiftTime(l.forearmsTime ?? '17:00', -30) })}
            onPlus={() => hmToMin(l.forearmsTime ?? '17:00') < 21 * 60 && set({ forearmsTime: shiftTime(l.forearmsTime ?? '17:00', 30) })}
          />
        </Row>
      ) : null}
        </>
      )}
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>💊 Prescription</Text>
          <Sub>At {fmtHM(data.reminders.rxTime)} on prescription days (every other weekday) until it’s ticked off</Sub>
        </View>
        <Switch value={l.rx} onValueChange={(v) => set({ rx: v })} trackColor={{ true: C.primary }} />
      </Row>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>💪 Morning reps screenshot</Text>
          <Sub>From {fmtHM(data.reminders.weighStart)} (when weigh-ins start) until it’s added on the Reps tab</Sub>
        </View>
        <Switch value={l.repsMorning} onValueChange={(v) => set({ repsMorning: v })} trackColor={{ true: C.primary }} />
      </Row>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>💪 Reps finished</Text>
          <Sub>From {fmtHM(l.repsEveningTime)} until a screenshot shows them done</Sub>
        </View>
        <Switch value={l.repsEvening} onValueChange={(v) => set({ repsEvening: v })} trackColor={{ true: C.primary }} />
      </Row>
      {l.repsEvening && (
        <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
          <Text style={{ color: C.text, fontSize: 14 }}>Reps lock starts at</Text>
          <Stepper
            label={fmtHM(l.repsEveningTime)}
            onMinus={() => hmToMin(l.repsEveningTime) > 6 * 60 && set({ repsEveningTime: shiftTime(l.repsEveningTime, -30) })}
            onPlus={() => hmToMin(l.repsEveningTime) < 23 * 60 && set({ repsEveningTime: shiftTime(l.repsEveningTime, 30) })}
          />
        </Row>
      )}

      {checkpoints.length > 0 && (
        <Sub style={{ marginTop: 8 }}>
          Today: {checkpoints.map((c) => `${c.emoji} ${fmtHM(c.hm)}${c.done ? ' ✓' : ''}`).join(' · ')}
          {'\n'}Each one locks at that time until it’s logged, then unlocks right away. Locks clear at midnight.
        </Sub>
      )}

      <Button
        small
        kind="ghost"
        title="🔄 Check locks now"
        style={{ alignSelf: 'flex-start', marginTop: 10 }}
        onPress={async () => {
          let err = '';
          try {
            await syncLocks(data);
          } catch (e) {
            err = e instanceof Error ? e.message : String(e);
          }
          const shield = (() => {
            try {
              return m.isShieldActive() ? 'on' : 'off';
            } catch {
              return '?';
            }
          })();
          const lines = [
            `Phone locks: ${l.enabled ? 'on' : 'OFF (turn on the switch at the top)'}`,
            `What gets locked: ${l.mode === 'all' ? 'every app' : 'apps I pick'}`,
            `Always open: ${allowed}`,
            l.mode === 'chosen' ? `Apps to lock: ${locked}` : '',
            `Due now: ${due.length ? due.map((c) => c.label).join(', ') : 'nothing'}`,
            ...checkpoints.map((c) => `${c.emoji} ${c.label}: locks ${fmtHM(c.hm)} · ${c.done ? 'done ✓' : 'not done'}`),
            `Water logged today: ${fmtWater(waterDrunk(data, today()), data.profile.units)} (each portion ${fmtWater(waterServingMl(data), data.profile.units)})`,
            `Scheduled in background: ${(() => {
              try {
                return m.getActivities().filter((a) => a.startsWith('dietlock_')).length;
              } catch {
                return '?';
              }
            })()} of ${checkpoints.length}`,
            `Last background lock: ${(() => {
              try {
                const ev = m
                  .getEvents()
                  .filter((e) => e.activityName.startsWith('dietlock_') && e.callbackName === 'intervalDidStart')
                  .sort((x, y) => +new Date(y.lastCalledAt) - +new Date(x.lastCalledAt))[0];
                return ev ? `${ev.activityName.replace('dietlock_', '').replace('_locked_apps', '')} at ${new Date(ev.lastCalledAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'none yet';
              } catch {
                return '?';
              }
            })()}`,
            `Screen Time shield: ${shield}`,
            err ? `Error: ${err}` : 'No errors',
          ].filter(Boolean);
          bump((n) => n + 1);
          Alert.alert('Phone locks status', lines.join('\n'));
        }}
      />
      {lockStatus.error && <Text style={{ color: C.danger, fontSize: 13, marginTop: 6 }}>Last error: {lockStatus.error}</Text>}

      {Picker && picking && (
        <Picker
          key={picking.draft}
          style={{ width: 1, height: 1 }}
          familyActivitySelectionId={picking.draft}
          includeEntireCategory={picking.id !== ALLOWED_APPS}
          headerText={picking.id === ALLOWED_APPS ? 'Apps that always stay open' : picking.id === BANNED_APPS ? 'Apps that are never allowed' : 'Apps to lock'}
          onSelectionChange={() => bump((n) => n + 1)}
          onDismissRequest={donePicking}
        />
      )}
    </Card>
  );
}
