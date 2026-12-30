import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { prettyDate, today, weightUnit } from '../calc';
import { exerciseHistory, fmtSet, fmtSets, programStatus, Slot, slotView } from '../program';
import { useStore } from '../store';
import { C, Card, H, Row, Sub } from './ui';

/** Every exercise in your program; tap one to see what you've done for it, newest first. */
export function ProgramHistory({ slot = 'fifteen' }: { slot?: Slot }) {
  const { data: store } = useStore();
  const data = slotView(store, slot);
  const [open, setOpen] = useState<string | null>(null);
  const all = exerciseHistory(data);
  if (!all.length) return null;
  // Today's session first, in the order you do them; then everything else A–Z.
  const todays = (programStatus(data, today())?.today?.exercises ?? []).map((e) => e.name.trim().toLowerCase());
  const isToday = new Set(todays);
  const list = [
    ...todays.filter((n, i) => todays.indexOf(n) === i).map((n) => all.find((h) => h.name.toLowerCase() === n)).filter((h) => !!h),
    ...all.filter((h) => !isToday.has(h.name.toLowerCase())),
  ];
  const nToday = list.length - all.filter((h) => !isToday.has(h.name.toLowerCase())).length;
  const unit = weightUnit(data.profile.units);
  return (
    <Card>
      <H>📈 History</H>
      <Sub style={{ marginBottom: 6 }}>Tap an exercise to see every set you’ve logged for it.</Sub>
      {list.map((h, idx) => {
        const isOpen = open === h.name;
        const header =
          idx === 0 && nToday ? 'Today’s session' : idx === nToday && nToday ? 'Everything else' : null;
        const best = h.entries.reduce<number | null>((m, e) => {
          for (const x of e.sets) {
            const w = parseFloat(x.w);
            if (Number.isFinite(w) && (m === null || w > m)) m = w;
          }
          return m;
        }, null);
        return (
          <View key={h.name} style={{ borderTopWidth: header ? 0 : 1, borderTopColor: C.line }}>
            {header ? (
              <Text style={{ fontSize: 12, fontWeight: '700', color: idx === 0 ? C.primary : C.sub, textTransform: 'uppercase', marginTop: idx ? 12 : 4, marginBottom: 2 }}>
                {header}
              </Text>
            ) : null}
            <Pressable onPress={() => setOpen(isOpen ? null : h.name)} style={{ paddingVertical: 10 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, flex: 1 }}>{h.name}</Text>
                <Text style={{ color: C.sub, fontSize: 13 }}>
                  {h.entries.length ? `${h.entries.length} logged${best !== null ? ` · best ${best} ${unit}` : ''}` : 'nothing yet'} {isOpen ? '▴' : '▾'}
                </Text>
              </Row>
              {!isOpen && h.entries[0] ? <Sub>Last: {fmtSets(h.entries[0].sets, unit)}</Sub> : null}
            </Pressable>
            {isOpen &&
              (h.entries.length ? (
                h.entries.map((e, i) => (
                  <View key={i} style={{ paddingVertical: 5, paddingLeft: 8 }}>
                    <Sub>
                      {prettyDate(e.date)} · W{e.week} D{e.day}
                    </Sub>
                    {e.sets.map((x, k) => (
                      <Row key={k} style={{ justifyContent: 'space-between', paddingLeft: 8 }}>
                        <Sub>Set {k + 1}</Sub>
                        <Text style={{ fontSize: 15, color: C.text, fontWeight: '600' }}>{fmtSet(x.w, x.r, unit)}</Text>
                      </Row>
                    ))}
                  </View>
                ))
              ) : (
                <Sub style={{ paddingLeft: 8, paddingBottom: 8 }}>Nothing logged yet.</Sub>
              ))}
          </View>
        );
      })}
    </Card>
  );
}
