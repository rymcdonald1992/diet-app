import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addDays, dayShort, prettyDate, today, weekLabel, weekStart } from '../calc';
import { dayBalance, fatEquivalent } from '../deficit';
import { firstDataDate, Grade, GRADE_COLOR, gradeFor, reportFor } from '../report';
import { useStore } from '../store';
import { Button, C, Card, H, Row, Segmented, Sub } from './ui';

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
          <Text style={{ fontSize: 15, color: C.text, flexShrink: 0 }}>
            {x.emoji} {x.label}
          </Text>
          <Text style={{ flex: 1, fontSize: 13, color: C.sub, textAlign: 'right' }}>{x.detail}</Text>
        </Row>
      ))}
      {(() => {
        const b = dayBalance(data, date);
        if (!b.logged) return null;
        const ok = b.deficit >= 0;
        return (
          <Row style={{ paddingVertical: 6, gap: 10, borderTopWidth: 1, borderTopColor: C.line, marginTop: 4 }}>
            <Text style={{ fontSize: 15, color: C.text, flexShrink: 0 }}>🔥 {ok ? 'Deficit' : 'Surplus'}</Text>
            <Text style={{ flex: 1, fontSize: 13, color: C.sub, textAlign: 'right' }}>
              <Text style={{ fontWeight: '700', color: ok ? C.primary : C.danger }}>{Math.abs(b.deficit).toLocaleString()} cal</Text>
              {b.partial ? ' so far' : ''} · burned {b.burned.toLocaleString()} − ate {b.eaten.toLocaleString()} · {fatEquivalent(b.deficit, data.profile.units)}
            </Text>
          </Row>
        );
      })()}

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

  const [view, setView] = useState<'calendar' | 'list'>('calendar');

  return (
    <Card>
      <H>🗂️ Report card history</H>
      <Segmented
        options={[
          { value: 'calendar', label: '📅 Calendar' },
          { value: 'list', label: '☰ List' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'calendar' ? (
        <ReportCalendar selected={selected} onPick={onPick} first={first} />
      ) : (
        <>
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
        </>
      )}
    </Card>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Month calendar (Mon–Sun) with each day's grade. Tap a day to open its report card. */
function ReportCalendar({ selected, onPick, first }: { selected: string; onPick: (d: string) => void; first: string }) {
  const { data } = useStore();
  const t = today();
  const [month, setMonth] = useState(t.slice(0, 7)); // "YYYY-MM"
  const [y, m] = month.split('-').map(Number);
  const firstOfMonth = `${month}-01`;
  const shift = (k: number) => {
    const d = new Date(y, m - 1 + k, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const canBack = month > first.slice(0, 7);
  const canFwd = month < t.slice(0, 7);

  // Grid starts on the Monday on/before the 1st, ends on the Sunday on/after the last day.
  const start = weekStart(firstOfMonth);
  const cells: (string | null)[] = [];
  for (let d = start; ; d = addDays(d, 1)) {
    const inMonth = d.slice(0, 7) === month;
    if (!inMonth && d > firstOfMonth && cells.length % 7 === 0) break;
    cells.push(inMonth ? d : null);
  }
  const rows = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  const graded = cells
    .filter((d): d is string => !!d && d <= t && d >= first)
    .map((d) => reportFor(data, d))
    .filter((r) => r.score !== null && !r.inProgress);
  const avg = graded.length ? Math.round(graded.reduce((s, r) => s + (r.score as number), 0) / graded.length) : null;
  const counts = (['A', 'B', 'C', 'D', 'F'] as Grade[]).map((g) => ({ g, n: graded.filter((r) => r.grade === g).length })).filter((x) => x.n);

  return (
    <View style={{ marginTop: 12 }}>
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
            if (!d) return <View key={j} style={{ flex: 1, height: 52 }} />;
            const has = d <= t && d >= first;
            const rep = has ? reportFor(data, d) : null;
            const isSel = d === selected;
            return (
              <Pressable
                key={j}
                disabled={!has}
                onPress={() => onPick(d)}
                style={{
                  flex: 1,
                  height: 52,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 10,
                  borderWidth: isSel ? 2 : 0,
                  borderColor: C.primary,
                  backgroundColor: d === t ? '#F1F5F9' : 'transparent',
                }}
              >
                <Text style={{ fontSize: 11, color: has ? C.text : '#CBD5E1', marginBottom: 2 }}>{Number(d.slice(8))}</Text>
                {rep ? <Badge grade={rep.grade} size={24} /> : <View style={{ height: 24 }} />}
              </Pressable>
            );
          })}
        </Row>
      ))}
      <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <Sub>{avg === null ? 'No grades this month yet' : `Month avg ${avg} · ${counts.map((x) => `${x.n} ${x.g}`).join(' · ')}`}</Sub>
        {avg !== null && <Badge grade={gradeFor(avg)} size={26} />}
      </Row>
      <Sub style={{ marginTop: 4 }}>Tap a day to open its report card.</Sub>
    </View>
  );
}
