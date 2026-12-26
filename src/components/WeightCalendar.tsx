import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { addDays, displayToKg, kgToDisplay, prettyDate, today, weekStart, weightUnit } from '../calc';
import { useStore } from '../store';
import { WeighIn } from '../types';
import { C, Card, H, Row, Sub } from './ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Month calendar (Mon–Sun) with the weight logged on each day. Tap a day to log, change or delete its weigh-in. */
export function WeightCalendar() {
  const { data, update } = useStore();
  const units = data.profile.units;
  const t = today();
  const [month, setMonth] = useState(t.slice(0, 7)); // "YYYY-MM"
  const [y, m] = month.split('-').map(Number);
  const firstOfMonth = `${month}-01`;
  const sorted = [...data.weighIns].sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map(sorted.map((w) => [w.date, w]));
  const earliest = sorted[0]?.date ?? t;
  const canBack = month > earliest.slice(0, 7);
  const canFwd = month < t.slice(0, 7);
  const shift = (k: number) => {
    const d = new Date(y, m - 1 + k, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  // The weigh-in before a date (for the up/down colour).
  const prevOf = (date: string): WeighIn | undefined => {
    let p: WeighIn | undefined;
    for (const w of sorted) {
      if (w.date >= date) break;
      p = w;
    }
    return p;
  };
  const show = (kg: number) => kgToDisplay(kg, units).toFixed(1);

  // Grid starts on the Monday on/before the 1st, ends on the Sunday on/after the last day.
  const cells: (string | null)[] = [];
  for (let d = weekStart(firstOfMonth); ; d = addDays(d, 1)) {
    const inMonth = d.slice(0, 7) === month;
    if (!inMonth && d > firstOfMonth && cells.length % 7 === 0) break;
    cells.push(inMonth ? d : null);
  }
  const rows = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  // This month: first and last weigh-in, and the change between them.
  const inMonth = sorted.filter((w) => w.date.slice(0, 7) === month);
  const change = inMonth.length >= 2 ? kgToDisplay(inMonth[inMonth.length - 1].kg - inMonth[0].kg, units) : null;

  const setWeight = (date: string, v: number) =>
    update((x) => ({ ...x, weighIns: [...x.weighIns.filter((w) => w.date !== date), { date, kg: displayToKg(v, units), at: Date.now() }] }));
  const remove = (date: string) => update((x) => ({ ...x, weighIns: x.weighIns.filter((w) => w.date !== date) }));

  const edit = (date: string) => {
    const w = byDate.get(date);
    const buttons = [
      { text: 'Cancel', style: 'cancel' as const },
      ...(w ? [{ text: 'Delete', style: 'destructive' as const, onPress: () => remove(date) }] : []),
      {
        text: 'Save',
        onPress: (v?: string) => {
          const n = parseFloat((v ?? '').replace(',', '.'));
          if (n > 0) setWeight(date, n);
        },
      },
    ];
    Alert.prompt(prettyDate(date), `Weight (${weightUnit(units)})`, buttons, 'plain-text', w ? show(w.kg) : '', 'decimal-pad');
  };

  return (
    <Card>
      <H>📅 Weight calendar</H>
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <Pressable onPress={() => canBack && shift(-1)} hitSlop={12}>
          <Text style={{ fontSize: 22, color: canBack ? C.primary : '#CBD5E1' }}>‹</Text>
        </Pressable>
        <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>
          {MONTHS[m - 1]} {y}
        </Text>
        <Pressable onPress={() => canFwd && shift(1)} hitSlop={12}>
          <Text style={{ fontSize: 22, color: canFwd ? C.primary : '#CBD5E1' }}>›</Text>
        </Pressable>
      </Row>
      <Row>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: C.sub, marginBottom: 4 }}>
            {d}
          </Text>
        ))}
      </Row>
      {rows.map((row, i) => (
        <Row key={i}>
          {row.map((d, j) => {
            if (!d) return <View key={j} style={{ flex: 1, height: 54 }} />;
            const future = d > t;
            const w = byDate.get(d);
            const p = w ? prevOf(d) : undefined;
            const up = w && p ? w.kg > p.kg + 1e-6 : false;
            const down = w && p ? w.kg < p.kg - 1e-6 : false;
            return (
              <Pressable
                key={j}
                disabled={future}
                onPress={() => edit(d)}
                style={{
                  flex: 1,
                  height: 54,
                  margin: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 8,
                  backgroundColor: w ? (down ? C.primarySoft : up ? C.dangerSoft : '#F1F5F9') : 'transparent',
                  borderWidth: d === t ? 2 : 0,
                  borderColor: C.primary,
                }}
              >
                <Text style={{ fontSize: 11, color: future ? '#CBD5E1' : C.sub }}>{Number(d.slice(8))}</Text>
                {w ? (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={{ fontSize: 13, fontWeight: '700', color: down ? C.primary : up ? C.danger : C.text, marginTop: 2 }}
                  >
                    {show(w.kg)}
                  </Text>
                ) : (
                  <Text style={{ fontSize: 13, color: 'transparent', marginTop: 2 }}>–</Text>
                )}
              </Pressable>
            );
          })}
        </Row>
      ))}
      <Sub style={{ marginTop: 10 }}>
        {inMonth.length === 0
          ? 'No weigh-ins this month.'
          : `${inMonth.length} weigh-in${inMonth.length === 1 ? '' : 's'}${
              change !== null ? ` · ${change <= 0 ? 'down' : 'up'} ${Math.abs(change).toFixed(1)} ${weightUnit(units)} this month` : ''
            }`}
      </Sub>
      <Sub style={{ marginTop: 4 }}>Green: down from your last weigh-in · red: up. Tap a day to log, change or delete its weight.</Sub>
    </Card>
  );
}
