import React, { useState } from 'react';
import { Alert, Text } from 'react-native';
import { today } from '../calc';
import { ALT_PER_WEEK, altOn, altUsedInWeek } from '../fifteenAlt';
import { HARD_MIN_MINUTES, hardWorkoutsOn } from '../health';
import { programStatus } from '../program';
import { useStore } from '../store';
import { Button, C, Card, Sub } from './ui';

/** 15 tab: swap today's 15 for a Hyrox / HIIT workout, proven by Apple Health. At most twice a week (Mon–Sun). */
export function FifteenAltCard() {
  const { data, update } = useStore();
  const [busy, setBusy] = useState(false);
  const date = today();
  const st = programStatus(data, date);
  if (!st || st.finished) return null;
  const alt = altOn(data, date);
  const used = altUsedInWeek(data, date);
  if (st.doneToday && !alt) return null;

  if (alt)
    return (
      <Card style={{ borderWidth: 1, borderColor: C.primary }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>✅ {alt.type} instead of the 15 today</Text>
        <Sub>
          {alt.minutes} min{alt.kcal ? ` · ${alt.kcal} kcal` : ''} · from {alt.source}. No 15 today: this session is saved for next time. {used} of {ALT_PER_WEEK} used this week.
        </Sub>
      </Card>
    );

  const check = async () => {
    setBusy(true);
    try {
      const list = await hardWorkoutsOn(date);
      if (list === null) {
        Alert.alert('🏋️ Hyrox / HIIT', 'This needs Apple Health on your iPhone.');
        return;
      }
      const w = list[0];
      if (!w) {
        Alert.alert(
          '🏋️ No workout found yet',
          `Apple Health has no HIIT, functional strength, cross training or mixed cardio workout of ${HARD_MIN_MINUTES}+ minutes today. Record it on your Watch or in the Fitness app (or make sure My Diet can read Workouts in Settings → Health → Data Access), then try again.`,
        );
        return;
      }
      update((d) => ({ ...d, fifteenAlt: { ...(d.fifteenAlt ?? {}), [date]: { type: w.type, minutes: w.minutes, kcal: w.kcal, source: w.source, at: Date.now() } } }));
    } catch (e) {
      Alert.alert('🏋️ Couldn’t read Apple Health', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const full = used >= ALT_PER_WEEK;
  return (
    <Card>
      <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>🏋️ Did Hyrox or HIIT today?</Text>
      <Sub style={{ marginBottom: 8 }}>
        {full
          ? `You’ve used both this week (Monday to Sunday). Do today’s 15.`
          : `It can replace today’s 15 (no lock, full marks), up to ${ALT_PER_WEEK} times a week. Proof comes from Apple Health: a HIIT, functional strength, cross training or mixed cardio workout of ${HARD_MIN_MINUTES}+ minutes today. ${used} of ${ALT_PER_WEEK} used this week.`}
      </Sub>
      <Button title={busy ? 'Checking Apple Health…' : '🏋️ I did Hyrox / HIIT instead'} onPress={check} disabled={busy || full} />
    </Card>
  );
}
