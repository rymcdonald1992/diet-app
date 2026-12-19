import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { today } from '../calc';
import { dayBalance, DayBalance, fatEquivalent, recentBalances } from '../deficit';
import { useStore } from '../store';
import { C, Card, H, Row, Sub } from './ui';

const n = (x: number) => Math.round(x).toLocaleString();
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function Breakdown({ b }: { b: DayBalance }) {
  const parts = [
    `resting ${n(b.resting)}${b.restingSource === 'apple' ? ' (Apple Health)' : b.restingSource === 'apple-avg' ? ' (Apple Health, recent average)' : ' (from your stats)'}`,
    b.source === 'health' ? `active ${n(b.active)}${b.partial ? ' so far' : ''}${b.restingSource === 'formula' ? ' (Apple Health)' : ''}` : `active ≈ ${n(b.active)} (your activity level)`,
    ...b.workouts.map((w) => `${w.emoji} ${w.name} ${n(w.kcal)}`),
  ];
  return (
    <>
      <Sub style={{ marginTop: 6 }}>Burned = {parts.join(' + ')}</Sub>
      {b.unticked.map((w) => (
        <Sub key={w.name} style={{ marginTop: 2 }}>
          {w.emoji} {w.name} (≈{n(w.kcal)} cal) isn’t counted until you tick it off in “Did you do it?”.
        </Sub>
      ))}
    </>
  );
}

/** 🔥 Calorie deficit for one day (burned − eaten), plus the last 7 days. Tap a day to open it. */
export function DeficitCard({ date, onPick }: { date: string; onPick?: (d: string) => void }) {
  const { data } = useStore();
  const units = data.profile.units;
  const b = dayBalance(data, date);
  const future = date > today();
  // The 7 days ending on the day shown (or today, for a future day).
  const week = recentBalances(data, 7, future ? today() : date);
  const loggedDays = week.filter((d) => d.logged);
  const weekTotal = loggedDays.reduce((s, d) => s + d.deficit, 0);
  const maxAbs = Math.max(300, ...loggedDays.map((d) => Math.abs(d.deficit)));
  const deficit = b.deficit >= 0;

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H>🔥 Calorie deficit</H>
        {b.partial && b.logged ? <Sub>so far today</Sub> : null}
      </Row>
      {future ? (
        <Sub>This day hasn’t happened yet.</Sub>
      ) : !b.logged ? (
        <Sub>Log what you eat{b.partial ? ' today' : ' that day'} to see the deficit. You’ve burned about {n(b.burned)} cal{b.partial ? ' so far' : ''}.</Sub>
      ) : (
        <>
          <Text style={{ fontSize: 26, fontWeight: '800', color: deficit ? C.primary : C.danger }}>
            {n(Math.abs(b.deficit))} cal {deficit ? 'deficit' : 'surplus'}
          </Text>
          <Text style={{ fontSize: 15, color: C.text, marginTop: 2 }}>
            Burned {n(b.burned)} − ate {n(b.eaten)}
            <Text style={{ color: C.sub }}>  ·  {fatEquivalent(b.deficit, units)}{deficit ? '' : ' gained'}</Text>
          </Text>
          <Breakdown b={b} />
          {b.partial ? (
            <Sub style={{ marginTop: 4 }}>The day isn’t over: active calories keep adding up, and anything else you eat comes off.</Sub>
          ) : null}
          {b.source === 'estimate' ? (
            <Sub style={{ marginTop: 4 }}>
              {data.health.connected ? 'No Apple Health activity for this day, so active calories are estimated.' : 'Connect Apple Health on the Me tab to use the calories you really burned.'}
            </Sub>
          ) : null}
        </>
      )}

      {loggedDays.length ? (
        <View style={{ marginTop: 14 }}>
          <Row style={{ alignItems: 'flex-end', gap: 6, height: 70 }}>
            {week.map((d) => {
              const h = d.logged ? Math.max(3, (Math.abs(d.deficit) / maxAbs) * 32) : 0;
              const on = d.date === date;
              return (
                <Pressable key={d.date} style={{ flex: 1, alignItems: 'center', height: 70 }} onPress={() => onPick?.(d.date)} disabled={!onPick}>
                  {/* deficit bars grow up from the middle line, surplus bars down */}
                  <View style={{ height: 33, justifyContent: 'flex-end', width: '70%' }}>
                    {d.logged && d.deficit >= 0 ? <View style={{ height: h, backgroundColor: C.primary, borderRadius: 3, opacity: d.partial ? 0.5 : 1 }} /> : null}
                  </View>
                  <View style={{ height: 1, backgroundColor: C.line, alignSelf: 'stretch' }} />
                  <View style={{ height: 22, width: '70%' }}>
                    {d.logged && d.deficit < 0 ? <View style={{ height: Math.min(22, h), backgroundColor: C.danger, borderRadius: 3 }} /> : null}
                  </View>
                  <Text style={{ fontSize: 11, color: on ? C.text : C.sub, fontWeight: on ? '800' : '500' }}>
                    {DOW[new Date(d.date + 'T12:00:00').getDay()]}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
          <Text style={{ fontSize: 14, color: C.text, marginTop: 8 }}>
            {week[6].date === today() ? 'Last 7 days' : 'Those 7 days'}:{' '}
            <Text style={{ fontWeight: '700', color: weekTotal >= 0 ? C.primary : C.danger }}>
              {n(Math.abs(weekTotal))} cal {weekTotal >= 0 ? 'deficit' : 'surplus'}
            </Text>{' '}
            <Text style={{ color: C.sub }}>
              {fatEquivalent(weekTotal, units)} · {loggedDays.length} day{loggedDays.length === 1 ? '' : 's'} logged
            </Text>
          </Text>
          {onPick ? <Sub style={{ marginTop: 2 }}>Tap a day to open it. Days with nothing logged are left out.</Sub> : null}
        </View>
      ) : null}
    </Card>
  );
}
