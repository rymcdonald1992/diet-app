import React from 'react';
import { Text, View } from 'react-native';
import { BurnDay, burnComparison } from '../burn';
import { dayShort, fmtWeight } from '../calc';
import { useStore } from '../store';
import { Units } from '../types';
import { C, Card, H, Row, Sub } from './ui';

const r = (n: number | null) => (n === null ? '—' : Math.round(n).toLocaleString());
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(Math.round(n)).toLocaleString()}`;
const pctText = (p: number) => `${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%`;

/** Me tab: total burn from steps vs from Apple's Active Energy, side by side. */
export function BurnCompareCard() {
  const { data } = useStore();
  if (!data.health.connected) return null;
  const cmp = burnComparison(data);
  const t = cmp.today;

  return (
    <Card>
      <H>🔥 Burn: steps vs Apple</H>
      <Sub style={{ marginBottom: 10 }}>
        Each day: resting burn from the formula (your weight that day, height and age) + steps × your weight that day (kg) × 0.0004.
        Flat ground, so a floor. Uses that day’s weigh-in, or your last one before it. Your daily target uses the step version.
      </Sub>

      <Row style={{ gap: 10 }}>
        <Panel
          title="Today so far"
          sub={`${r(t.steps)} steps · resting counted to now`}
          stepActive={t.stepActive}
          appleActive={t.appleActive}
          stepTotal={t.stepTotal}
          appleTotal={t.appleTotal}
          diff={t.diff}
          pct={t.pct}
        />
        <Panel
          title={cmp.avg ? `7-day average (${cmp.avg.days} days)` : '7-day average'}
          sub={cmp.avg ? `${r(cmp.avg.steps)} steps/day` : 'Needs days with both steps and Apple data'}
          stepActive={cmp.avg?.stepActive ?? null}
          appleActive={cmp.avg?.appleActive ?? null}
          stepTotal={cmp.avg?.stepTotal ?? null}
          appleTotal={cmp.avg?.appleTotal ?? null}
          diff={cmp.avg?.diff ?? null}
          pct={cmp.avg?.pct ?? null}
        />
      </Row>
      <Sub style={{ marginTop: 8 }}>
        Total = resting burn ({r(cmp.avg?.bmr ?? null)} cal/day on average) + active calories. Difference = Apple total − step total.
      </Sub>

      {/* Day by day */}
      <View style={{ marginTop: 14 }}>
        <Row style={{ paddingBottom: 6, borderBottomWidth: 1, borderColor: C.line }}>
          <Cell w={44} bold>Day</Cell>
          <Cell bold>Weight</Cell>
          <Cell bold>Steps</Cell>
          <Cell bold>Step total</Cell>
          <Cell bold>Apple total</Cell>
          <Cell bold>Diff</Cell>
        </Row>
        {[t, ...cmp.days].map((d) => (
          <DayRow key={d.date} d={d} units={data.profile.units} />
        ))}
      </View>

      {cmp.workoutDays > 0 || t.workouts.length > 0 ? (
        <Sub style={{ marginTop: 8, color: '#B45309' }}>
          ⚠️ Days marked with a workout: the step method doesn’t count non-step exercise (lifting, cycling, swimming), so the step total
          may be too low there. Workout calories aren’t added to your target, so it stays on the low side.
        </Sub>
      ) : null}
    </Card>
  );
}

function Panel(p: {
  title: string;
  sub: string;
  stepActive: number | null;
  appleActive: number | null;
  stepTotal: number | null;
  appleTotal: number | null;
  diff: number | null;
  pct: number | null;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, borderRadius: 12, padding: 10 }}>
      <Text style={{ fontWeight: '700', color: C.text }}>{p.title}</Text>
      <Sub style={{ fontSize: 11, marginBottom: 8 }}>{p.sub}</Sub>
      <Line label="👟 Steps" total={p.stepTotal} active={p.stepActive} strong />
      <Line label="⌚ Apple" total={p.appleTotal} active={p.appleActive} />
      <View style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderColor: C.line }}>
        {p.diff !== null && p.pct !== null ? (
          <Text style={{ fontWeight: '700', color: C.text }}>
            {signed(p.diff)} cal ({pctText(p.pct)})
          </Text>
        ) : (
          <Text style={{ color: C.sub }}>—</Text>
        )}
        <Sub style={{ fontSize: 11 }}>Apple vs steps</Sub>
      </View>
    </View>
  );
}

function Line({ label, total, active, strong }: { label: string; total: number | null; active: number | null; strong?: boolean }) {
  return (
    <View style={{ marginBottom: 4 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 13, color: C.sub }}>{label}</Text>
        <Text style={{ fontSize: 18, fontWeight: strong ? '800' : '600', color: C.text }}>{r(total)}</Text>
      </Row>
      <Sub style={{ fontSize: 11, textAlign: 'right' }}>{active === null ? 'no data' : `${r(active)} active`}</Sub>
    </View>
  );
}

function DayRow({ d, units }: { d: BurnDay; units: Units }) {
  return (
    <View style={{ paddingVertical: 6, borderBottomWidth: 1, borderColor: C.line }}>
      <Row>
        <Cell w={44}>{d.partial ? 'Today' : dayShort(d.date)}</Cell>
        <Cell>{fmtWeight(d.kg, units)}</Cell>
        <Cell>{r(d.steps)}</Cell>
        <Cell>{r(d.stepTotal)}</Cell>
        <Cell>{r(d.appleTotal)}</Cell>
        <Cell>{d.diff !== null && d.pct !== null ? `${signed(d.diff)}\n${pctText(d.pct)}` : '—'}</Cell>
      </Row>
      {d.workouts.length > 0 && (
        <Text style={{ fontSize: 11, color: '#B45309', marginTop: 2 }}>
          ⚠️ {d.workouts.map((w) => `${w.emoji} ${w.name}${w.done ? ' (done)' : ''}`).join(', ')}: step total may be low
        </Text>
      )}
    </View>
  );
}

function Cell({ children, w, bold }: { children: React.ReactNode; w?: number; bold?: boolean }) {
  return (
    <Text style={[{ fontSize: 12, color: bold ? C.sub : C.text, fontWeight: bold ? '700' : '400', textAlign: 'right' }, w ? { width: w, textAlign: 'left' } : { flex: 1 }]}>
      {children}
    </Text>
  );
}
