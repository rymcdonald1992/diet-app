import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { WeightCalendar } from '../components/WeightCalendar';
import { Streaks } from '../components/Streaks';
import { Button, C, Card, Field, H, Row, Sub } from '../components/ui';
import {
  currentWeightKg,
  displayToKg,
  fmtWeight,
  goalEta,
  kgToDisplay,
  num,
  prettyDate,
  today,
  weightUnit,
} from '../calc';
import { useStore } from '../store';
import { dayNum, trendSummary, weightTrend } from '../trend';
import { ReportCard, ReportHistory } from '../components/ReportCard';

export function ProgressScreen() {
  const { data, update } = useStore();
  const units = data.profile.units;
  const [input, setInput] = useState('');
  const [reportDate, setReportDate] = useState(today());
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sorted = [...data.weighIns].sort((a, b) => a.date.localeCompare(b.date));
  const cur = currentWeightKg(data);
  const start = sorted[0]?.kg ?? data.profile.startWeightKg;
  const goal = data.profile.goalWeightKg;
  const lost = start - cur;
  const eta = goalEta(data);
  const tr = trendSummary(sorted, goal, today());
  const perWeek = (kg: number) => fmtWeight(Math.abs(kg), units);

  const save = () => {
    const v = num(input);
    if (v <= 0) return;
    const kg = displayToKg(v, units);
    const d = today();
    update((x) => ({ ...x, weighIns: [...x.weighIns.filter((w) => w.date !== d), { date: d, kg, at: Date.now() }] }));
    setInput('');
  };

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <ReportCard date={reportDate} setDate={setReportDate} />

      <ReportHistory
        selected={reportDate}
        onPick={(d) => {
          setReportDate(d);
          scroll.current?.scrollTo({ y: 0, animated: true });
        }}
      />

      <Streaks />

      <Card>
        <H>⚖️ Weight</H>
        <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <Stat label="Current" value={fmtWeight(cur, units)} />
          <Stat label={lost >= 0 ? 'Lost' : 'Gained'} value={fmtWeight(Math.abs(lost), units)} />
          <Stat label="To goal" value={fmtWeight(Math.max(0, cur - goal), units)} />
        </Row>
        {tr && sorted.length >= 2 ? (
          <View style={{ backgroundColor: C.bg, borderRadius: 10, padding: 10, marginBottom: 12 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>
              📉 Trend: {fmtWeight(tr.trendKg, units)}
              {tr.weeklyKg !== null
                ? Math.abs(tr.weeklyKg) < 0.05
                  ? ' · holding steady'
                  : tr.weeklyKg < 0
                    ? ` · losing ${perWeek(tr.weeklyKg)}/week`
                    : ` · gaining ${perWeek(tr.weeklyKg)}/week`
                : ''}
            </Text>
            <Sub style={{ marginTop: 2 }}>
              {tr.goalDate
                ? `At this rate you’ll reach ${fmtWeight(goal, units)} around ${prettyDate(tr.goalDate)}.`
                : tr.weeklyKg === null
                  ? 'Weigh in a few more times over 10+ days to see your weekly rate and goal date.'
                  : tr.trendKg <= goal
                    ? 'You’re at your goal. 🎉'
                    : 'Not trending down right now, so there’s no goal date yet.'}{' '}
              The trend smooths out daily water swings, so one salty day won’t move it much.
            </Sub>
          </View>
        ) : null}
        {eta && <Sub style={{ marginBottom: 12 }}>At your planned pace you’ll hit {fmtWeight(goal, units)} around {eta}.</Sub>}
        <WeightChart points={sorted.slice(-60)} goalKg={goal} units={units} />
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Today's weigh-in"
            value={input}
            onChangeText={setInput}
            keyboardType="decimal-pad"
            suffix={weightUnit(units)}
            placeholder={kgToDisplay(cur, units).toFixed(1)}
            onSubmitEditing={save}
          />
          <Button title="Save" onPress={save} disabled={!input.trim()} />
        </Row>
      </Card>

      <WeightCalendar />

      {sorted.length > 0 && (
        <Card>
          <H>Weigh-in history</H>
          {[...sorted].reverse().slice(0, 30).map((w, i, arr) => {
            const prev = arr[i + 1];
            const diff = prev ? kgToDisplay(w.kg - prev.kg, units) : 0;
            return (
              <Pressable
                key={w.date}
                onLongPress={() =>
                  Alert.alert('Delete weigh-in?', prettyDate(w.date), [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => update((x) => ({ ...x, weighIns: x.weighIns.filter((y) => y.date !== w.date) })) },
                  ])
                }
              >
                <Row style={{ justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
                  <Text style={{ color: C.text }}>{prettyDate(w.date)}</Text>
                  <Row style={{ gap: 10 }}>
                    {prev && (
                      <Text style={{ color: diff <= 0 ? C.primary : C.danger, fontSize: 13 }}>
                        {diff > 0 ? '+' : ''}
                        {diff.toFixed(1)}
                      </Text>
                    )}
                    <Text style={{ color: C.text, fontWeight: '600' }}>{fmtWeight(w.kg, units)}</Text>
                  </Row>
                </Row>
              </Pressable>
            );
          })}
          <Sub style={{ marginTop: 8 }}>Long-press to delete</Sub>
        </Card>
      )}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ fontSize: 18, fontWeight: '700', color: C.text }}>{value}</Text>
      <Sub>{label}</Sub>
    </View>
  );
}

function WeightChart({ points, goalKg, units }: { points: { date: string; kg: number }[]; goalKg: number; units: 'imperial' | 'metric' }) {
  const { width } = useWindowDimensions();
  const W = width - 64;
  const H = 170;
  const pad = 24;
  if (points.length < 2) {
    return (
      <View style={{ height: 80, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg, borderRadius: 12 }}>
        <Sub>Log two or more weigh-ins to see your trend</Sub>
      </View>
    );
  }
  const t = weightTrend(points);
  const vals = t.map((p) => kgToDisplay(p.kg, units));
  const trend = t.map((p) => kgToDisplay(p.trend, units));
  const g = kgToDisplay(goalKg, units);
  const lo = Math.min(...vals, ...trend, g) - 1;
  const hi = Math.max(...vals, ...trend, g) + 1;
  const d0 = dayNum(t[0].date);
  const span = Math.max(1, dayNum(t[t.length - 1].date) - d0);
  const x = (i: number) => pad + ((dayNum(t[i].date) - d0) / span) * (W - pad * 2);
  const y = (v: number) => pad / 2 + (1 - (v - lo) / (hi - lo)) * (H - pad - 8);
  return (
    <View>
      <Svg width={W} height={H}>
        <Line x1={pad} x2={W - pad} y1={y(g)} y2={y(g)} stroke={C.primary} strokeDasharray="4 4" strokeWidth={1} />
        <SvgText x={W - pad} y={y(g) - 4} fontSize={10} fill={C.primary} textAnchor="end">
          goal
        </SvgText>
        {vals.map((v, i) => (
          <Circle key={i} cx={x(i)} cy={y(v)} r={3} fill={C.sub} opacity={0.5} />
        ))}
        <Polyline points={trend.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={C.primary} strokeWidth={3} strokeLinejoin="round" />
        <SvgText x={pad} y={H - 2} fontSize={10} fill={C.sub}>
          {hi.toFixed(0)}–{lo.toFixed(0)} {weightUnit(units)}
        </SvgText>
      </Svg>
      <Sub style={{ fontSize: 12, textAlign: 'center' }}>● weigh-ins · ━ trend</Sub>
    </View>
  );
}
