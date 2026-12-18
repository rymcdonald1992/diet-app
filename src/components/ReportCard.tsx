import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addDays, dayShort, prettyDate, today } from '../calc';
import { Grade, GRADE_COLOR, gradeFor, reportFor } from '../report';
import { useStore } from '../store';
import { C, Card, H, Row, Sub } from './ui';

function Badge({ grade, size = 28 }: { grade: Grade | null; size?: number }) {
  const color = grade ? GRADE_COLOR[grade] : '#CBD5E1';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.5 }}>{grade ?? '–'}</Text>
    </View>
  );
}

/** Daily report card: a grade for calories, protein, water, steps, weigh-in, plan and habits, plus overall. */
export function ReportCard() {
  const { data } = useStore();
  const [date, setDate] = useState(today());
  const r = reportFor(data, date);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map((d) => ({ d, rep: reportFor(data, d) }));

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <H>📋 Report card</H>
        <Row style={{ gap: 14 }}>
          <Pressable onPress={() => setDate(addDays(date, -1))} hitSlop={10}>
            <Text style={{ fontSize: 20, color: C.primary }}>‹</Text>
          </Pressable>
          <Pressable onPress={() => setDate(today())}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>{prettyDate(date)}</Text>
          </Pressable>
          <Pressable onPress={() => date < today() && setDate(addDays(date, 1))} hitSlop={10}>
            <Text style={{ fontSize: 20, color: date < today() ? C.primary : '#CBD5E1' }}>›</Text>
          </Pressable>
        </Row>
      </Row>

      <Row style={{ gap: 14, marginBottom: 10 }}>
        <Badge grade={r.grade} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: C.text }}>
            {r.score === null ? 'Nothing to grade yet' : `${r.score} / 100${r.inProgress ? ' so far' : ''}`}
          </Text>
          {r.wins.length > 0 && <Sub>💪 Nailed: {r.wins.join(', ')}</Sub>}
          {r.workOn.length > 0 && <Sub>🎯 Work on: {r.workOn.join(', ')}</Sub>}
        </View>
      </Row>

      {r.items.map((x) => (
        <Row key={x.key} style={{ paddingVertical: 6, gap: 10 }}>
          <Badge grade={x.score === null ? null : gradeFor(x.score)} />
          <Text style={{ flex: 1, fontSize: 15, color: C.text }}>
            {x.emoji} {x.label}
          </Text>
          <Text style={{ fontSize: 13, color: C.sub }}>{x.detail}</Text>
        </Row>
      ))}

      <Text style={{ fontSize: 13, color: C.sub, marginTop: 12, marginBottom: 6 }}>Last 7 days</Text>
      <Row style={{ justifyContent: 'space-between' }}>
        {week.map(({ d, rep }) => (
          <Pressable key={d} onPress={() => setDate(d)} style={{ alignItems: 'center', gap: 4, opacity: d === date ? 1 : 0.75 }}>
            <Badge grade={rep.grade} size={d === date ? 34 : 30} />
            <Text style={{ fontSize: 11, color: d === date ? C.text : C.sub, fontWeight: d === date ? '700' : '400' }}>{dayShort(d)}</Text>
          </Pressable>
        ))}
      </Row>
      {r.inProgress && <Sub style={{ marginTop: 8 }}>Today is graded on pace: where you should be by now. The final grade locks in at 10 PM.</Sub>}
    </Card>
  );
}
