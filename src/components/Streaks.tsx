import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../store';
import { computeStreak, recentDays, STREAKS, StreakKind } from '../streaks';
import { dayShort } from '../calc';
import { C, Card, H, Row, Sub } from './ui';

/** Streak cards: current run, personal best, and the last 14 days as dots. */
export function Streaks() {
  const { data } = useStore();
  const [open, setOpen] = useState<StreakKind>('target');

  const all = STREAKS.map((s) => ({ ...s, ...computeStreak(data, s.kind) }));
  const sel = all.find((s) => s.kind === open)!;
  const days = recentDays(data, open, 14);

  return (
    <Card>
      <H>🔥 Streaks</H>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {all.map((s) => {
          const on = s.kind === open;
          return (
            <Pressable
              key={s.kind}
              onPress={() => setOpen(s.kind)}
              style={{
                width: '31%',
                flexGrow: 1,
                padding: 10,
                borderRadius: 12,
                backgroundColor: on ? '#FFF7ED' : C.bg,
                borderWidth: 2,
                borderColor: on ? '#FB923C' : 'transparent',
              }}
            >
              <Text style={{ fontSize: 13, color: C.sub }}>
                {s.emoji} {s.label}
              </Text>
              <Text style={{ fontSize: 26, fontWeight: '800', color: s.current > 0 ? '#EA580C' : C.text }}>
                {s.current}
                <Text style={{ fontSize: 13, fontWeight: '500', color: C.sub }}> day{s.current === 1 ? '' : 's'}</Text>
              </Text>
              <Sub>Best {s.best}</Sub>
            </Pressable>
          );
        })}
      </View>

      <Text style={{ marginTop: 14, fontSize: 14, color: C.text, fontWeight: '600' }}>
        {sel.emoji} {sel.label}
      </Text>
      <Sub>{sel.hint}</Sub>
      <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
        {days.map((d, i) => (
          <View key={d.date} style={{ alignItems: 'center', width: `${100 / 14}%` }}>
            <View
              style={{
                width: 16,
                height: 16,
                borderRadius: 8,
                backgroundColor: d.met ? '#F97316' : C.line,
                borderWidth: i === days.length - 1 ? 2 : 0,
                borderColor: C.text,
              }}
            />
            <Text style={{ fontSize: 9, color: C.sub, marginTop: 3 }}>{dayShort(d.date).slice(0, 1)}</Text>
          </View>
        ))}
      </Row>
      <Sub style={{ marginTop: 8 }}>
        {sel.todayDone
          ? "✅ Today's done — streak secured."
          : sel.current > 0
            ? `Do it today to make it ${sel.current + 1} days.`
            : 'Start a new streak today!'}
      </Sub>
    </Card>
  );
}
