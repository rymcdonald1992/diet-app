import React, { useState } from 'react';
import { ActivityIndicator, Alert, Switch, Text, View } from 'react-native';
import { fmtHM, prettyDate, shiftTime, today, WEEKDAYS } from '../calc';
import { holidayOn, nextHoliday } from '../holidays';
import { applyHealthReading, readActiveEnergy } from '../health';
import { useStore } from '../store';
import { AppData, WakeAlarm } from '../types';
import { pickRecipePhoto, scanWatchSteps, imageHash, ScanError } from '../ai';
import { addWatchPhoto, watchPhotoProblem, allowAlarms, morningSteps, offOn, upOn, WAKE_EVERY_MIN, WAKE_FOR_MIN, wakeFrom, wakePending } from '../wake';
import { Button, C, Card, Row, Stepper, Sub } from './ui';

/** Reminders tab: the wake-up alarm's settings. */
export function WakeCard() {
  const { data, update } = useStore();
  const w = data.wake;
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<WakeAlarm>) => update((d) => ({ ...d, wake: { ...d.wake, ...p } }));

  const turnOn = async (v: boolean) => {
    if (!v) return set({ on: false });
    setBusy(true);
    const status = await allowAlarms();
    setBusy(false);
    if (status === 'authorized') set({ on: true, allowed: true });
    else if (status === 'unavailable') Alert.alert('Needs the newest My Diet', 'Install the latest build from TestFlight (iOS 26.1 or newer).');
    else Alert.alert('Alarms are off for My Diet', 'Turn them on in the Settings app: Apps, My Diet, Alarms.');
  };

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>⏰ Wake-up alarm</Text>
          <Sub>
            Rings like the Clock app (through silent mode), then every {WAKE_EVERY_MIN} min for an hour until you weigh in or walk {w.steps} steps
          </Sub>
        </View>
        {busy ? <ActivityIndicator /> : <Switch value={w.on} onValueChange={turnOn} trackColor={{ true: C.primary }} />}
      </Row>
      {w.on ? (
        <>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>Wake up at</Text>
            <Stepper label={fmtHM(w.time)} onMinus={() => set({ time: shiftTime(w.time, -15) })} onPlus={() => set({ time: shiftTime(w.time, 15) })} />
          </Row>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>Steps to stop it</Text>
            <Stepper
              label={w.steps.toLocaleString()}
              onMinus={() => w.steps > 100 && set({ steps: w.steps - 100 })}
              onPlus={() => w.steps < 2000 && set({ steps: w.steps + 100 })}
            />
          </Row>
          <Text style={{ color: C.text, fontSize: 15, marginTop: 4 }}>Mornings off (tap to switch)</Text>
          <Row style={{ gap: 6, flexWrap: 'wrap', marginTop: 4, marginBottom: 6 }}>
            {WEEKDAYS.map((name, n) => {
              const off = (w.offDays ?? []).includes(n);
              return (
                <Button
                  key={n}
                  small
                  kind={off ? 'primary' : 'ghost'}
                  title={`${name.slice(0, 3)}${off ? ' off' : ''}`}
                  onPress={() => set({ offDays: off ? (w.offDays ?? []).filter((x) => x !== n) : [...(w.offDays ?? []), n].sort() })}
                />
              );
            })}
          </Row>
          <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontSize: 15 }}>🎉 No alarm on holidays</Text>
              <Sub>Ontario holidays{nextHoliday(today()) ? `. Next: ${nextHoliday(today())!.name}, ${prettyDate(nextHoliday(today())!.date)}` : ''}</Sub>
            </View>
            <Switch value={w.holidaysOff !== false} onValueChange={(v) => set({ holidaysOff: v })} trackColor={{ true: C.primary }} />
          </Row>
          <Sub>
            {w.holidaysOff !== false && holidayOn(today()) ? `🎉 ${holidayOn(today())}: no alarm, sleep in.` : offOn(data, today()) ? '😴 No alarm today: sleep in.' : upOn(data, today()) ? '✅ You’re up today: the rest of today’s alarms are cancelled.' : `Steps since ${fmtHM(wakeFrom(data))}: ${morningSteps(data, today()).toLocaleString()}. Steps and weigh-ins before then don’t count.`} Tip: put your phone
            across the room. Last alarm {fmtHM(shiftTime(w.time, WAKE_FOR_MIN - WAKE_EVERY_MIN))}.
          </Sub>
        </>
      ) : null}
    </Card>
  );
}

/** Today tab, while the alarm is going: how to stop it. */
export function WakeBanner() {
  const { data, update } = useStore();
  const [checking, setChecking] = useState(false);
  if (!wakePending(data)) return null;
  const steps = morningSteps(data, today());
  return (
    <View style={{ backgroundColor: '#F59E0B', borderRadius: 14, padding: 14, marginBottom: 12 }}>
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }}>⏰ Up yet?</Text>
      <Text style={{ color: '#FFFBEB', fontSize: 14, marginTop: 2 }}>
        The alarm keeps going every {WAKE_EVERY_MIN} min until you weigh in (Today checklist) or walk {data.wake.steps} steps ({steps.toLocaleString()} since {fmtHM(wakeFrom(data))}).
      </Text>
      {checking ? (
        <ActivityIndicator color="#fff" style={{ marginTop: 8, alignSelf: 'flex-start' }} />
      ) : (
        <Button
          small
          kind="ghost"
          title="🔄 Check my steps"
          style={{ marginTop: 8, alignSelf: 'flex-start' }}
          onPress={async () => {
            setChecking(true);
            const r = await readActiveEnergy().catch(() => null);
            if (r) update((d) => applyHealthReading(d, r));
            setChecking(false);
          }}
        />
      )}
      {!checking ? (
        <Button small kind="ghost" title="📸 Photo of my watch" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => watchPhoto(data, update, setChecking)} />
      ) : null}
    </View>
  );
}

/** Prove the steps with a photo of your watch (Apple Health can lag behind): Claude reads the step count. */
async function watchPhoto(data: AppData, update: (fn: (d: AppData) => AppData) => void, setBusy: (b: boolean) => void) {
  try {
    const base64 = await pickRecipePhoto('camera');
    if (!base64) return;
    setBusy(true);
    const out = await scanWatchSteps(base64);
    const date = today();
    const hash = imageHash(base64);
    const problem = watchPhotoProblem(data, date, out.steps, hash, out.shown_time);
    if (problem) {
      Alert.alert('Not yet', problem);
      return;
    }
    update((d) => addWatchPhoto(d, date, out.steps, hash));
    Alert.alert('✅ You’re up', `${out.steps.toLocaleString()} steps. The rest of today’s alarms are cancelled.`);
  } catch (e) {
    Alert.alert('Couldn’t read it', e instanceof ScanError || e instanceof Error ? e.message : 'Try again.');
  } finally {
    setBusy(false);
  }
}
