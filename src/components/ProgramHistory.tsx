import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { prettyDate, weightUnit } from '../calc';
import { exerciseHistory, fmtSet } from '../program';
import { useStore } from '../store';
import { C, Card, H, Row, Sub } from './ui';

/** Every exercise in your program; tap one to see what you've done for it, newest first. */
export function ProgramHistory() {
  const { data } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const list = exerciseHistory(data);
  if (!list.length) return null;
  const unit = weightUnit(data.profile.units);
  return (
    <Card>
      <H>📈 History</H>
      <Sub style={{ marginBottom: 6 }}>Tap an exercise to see every weight and rep count you’ve logged for it.</Sub>
      {list.map((h) => {
        const isOpen = open === h.name;
        const best = h.entries.reduce<number | null>((m, e) => {
          const w = parseFloat(e.weight);
          return Number.isFinite(w) && (m === null || w > m) ? w : m;
        }, null);
        return (
          <View key={h.name} style={{ borderTopWidth: 1, borderTopColor: C.line }}>
            <Pressable onPress={() => setOpen(isOpen ? null : h.name)} style={{ paddingVertical: 10 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, flex: 1 }}>{h.name}</Text>
                <Text style={{ color: C.sub, fontSize: 13 }}>
                  {h.entries.length ? `${h.entries.length} logged${best !== null ? ` · best ${best} ${unit}` : ''}` : 'nothing yet'} {isOpen ? '▴' : '▾'}
                </Text>
              </Row>
              {!isOpen && h.entries[0] ? <Sub>Last: {fmtSet(h.entries[0].weight, h.entries[0].reps, unit)}</Sub> : null}
            </Pressable>
            {isOpen &&
              (h.entries.length ? (
                h.entries.map((e, i) => (
                  <Row key={i} style={{ justifyContent: 'space-between', paddingVertical: 5, paddingLeft: 8 }}>
                    <Sub>
                      {prettyDate(e.date)} · W{e.week} D{e.day}
                    </Sub>
                    <Text style={{ fontSize: 15, color: C.text, fontWeight: '600' }}>{fmtSet(e.weight, e.reps, unit)}</Text>
                  </Row>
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
