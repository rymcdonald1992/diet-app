import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { fmtHM, shiftTime, uid, WEEKDAYS } from '../calc';
import { useStore } from '../store';
import { Workout } from '../types';
import { Button, C, Card, H, Row, Segmented, Stepper, Sub } from './ui';

/** Weekly workouts (e.g. soccer): reminders and checklist only; no calories are added. */
export function WorkoutsCard() {
  const { data, update } = useStore();
  const set = (id: string, p: Partial<Workout>) =>
    update((d) => ({ ...d, workouts: d.workouts.map((w) => (w.id === id ? { ...w, ...p } : w)) }));
  const remove = (id: string) => update((d) => ({ ...d, workouts: d.workouts.filter((w) => w.id !== id) }));
  const add = () =>
    update((d) => ({
      ...d,
      workouts: [...d.workouts, { id: uid(), emoji: '🏃', name: 'Workout', weekday: 6, time: '10:00', minutes: 60, met: 6, tracked: false }],
    }));

  return (
    <Card>
      <H>🏃 Weekly workouts</H>
      <Sub style={{ marginBottom: 8 }}>
        Your schedule, for reminders and the Today checklist. Workout calories aren’t added to what you burn: that’s steps only, so it stays on the low side.
      </Sub>
      {data.workouts.map((w) => (
        <View key={w.id} style={{ borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingTop: 10, marginTop: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>
              {w.emoji} {w.name} · {WEEKDAYS[w.weekday]}
            </Text>
            <Pressable onPress={() => remove(w.id)} hitSlop={10}>
              <Text style={{ color: C.danger }}>Remove</Text>
            </Pressable>
          </Row>
          <Segmented options={WEEKDAYS.map((d, i) => ({ value: i, label: d.slice(0, 2) }))} value={w.weekday} onChange={(v) => set(w.id, { weekday: v })} />
          <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>Starts</Text>
            <Stepper label={fmtHM(w.time)} onMinus={() => set(w.id, { time: shiftTime(w.time, -30) })} onPlus={() => set(w.id, { time: shiftTime(w.time, 30) })} />
          </Row>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>Length</Text>
            <Stepper
              label={`${w.minutes} min`}
              onMinus={() => set(w.id, { minutes: Math.max(15, w.minutes - 15) })}
              onPlus={() => set(w.id, { minutes: Math.min(240, w.minutes + 15) })}
            />
          </Row>
        </View>
      ))}
      <Button kind="ghost" title="+ Add workout" onPress={add} style={{ marginTop: 10 }} />
    </Card>
  );
}
