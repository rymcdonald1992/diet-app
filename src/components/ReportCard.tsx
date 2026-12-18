import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addDays, dayShort, prettyDate, today, weekLabel, weekStart } from '../calc';
import { firstDataDate, Grade, GRADE_COLOR, gradeFor, reportFor } from '../report';
import { useStore } from '../store';
import { Button, C, Card, H, Row, Sub } from './ui';

export function Badge({ grade, size = 28 }: { grade: Grade | null; size?: number }) {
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
export function ReportCard({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const { data } = useStore();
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

/** Every past report card, newest first, grouped by week with the week's average. Tap a day to open it. */
export function ReportHistory({ selected, onPick }: { selected: string; onPick: (d: string) => void }) {
  const { data } = useStore();
  const [weeksShown, setWeeksShown] = useState(2);
  const first = firstDataDate(data);
  const weeks: string[] = [];
  for (let m = weekStart(today()); m >= weekStart(first); m = addDays(m, -7)) weeks.push(m);

  return (
    <Card>
      <H>🗂️ Report card history</H>
      {weeks.slice(0, weeksShown).map((monday) => {
        const days = Array.from({ length: 7 }, (_, i) => addDays(monday, 6 - i)).filter((d) => d <= today() && d >= first);
        const reps = days.map((d) => reportFor(data, d));
        const scored = reps.filter((r) => r.score !== null && !r.inProgress);
        const avg = scored.length ? Math.round(scored.reduce((s, r) => s + (r.score as number), 0) / scored.length) : null;
        return (
          <View key={monday} style={{ marginTop: 10 }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: C.text }}>{weekLabel(monday)}</Text>
              <Row style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, color: C.sub }}>{avg === null ? 'No grade' : `Week avg ${avg}`}</Text>
                <Badge grade={avg === null ? null : gradeFor(avg)} size={24} />
              </Row>
            </Row>
            {reps.map((r) => (
              <Pressable
                key={r.date}
                onPress={() => onPick(r.date)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 6,
                  paddingHorizontal: 6,
                  borderRadius: 8,
                  backgroundColor: r.date === selected ? '#F1F5F9' : 'transparent',
                }}
              >
                <Badge grade={r.grade} size={26} />
                <Text style={{ width: 92, fontSize: 14, color: C.text }}>{prettyDate(r.date)}</Text>
                <Text style={{ flex: 1, fontSize: 12, color: C.sub }} numberOfLines={1}>
                  {r.score === null ? 'Nothing logged' : `${r.score}${r.inProgress ? ' so far' : ''}${r.workOn.length ? ' · work on ' + r.workOn.map((w) => w.split(' (')[0]).join(', ') : ' · all good'}`}
                </Text>
                <Text style={{ color: C.sub }}>›</Text>
              </Pressable>
            ))}
          </View>
        );
      })}
      {weeks.length > weeksShown && <Button kind="ghost" title="Show older weeks" onPress={() => setWeeksShown(weeksShown + 4)} style={{ marginTop: 10 }} />}
    </Card>
  );
}
