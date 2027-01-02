// Bike tab, Phase 1: connect to an FTMS bike (QZ rebroadcasting the Echelon EX5) and show live numbers.
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useRef } from 'react';
import type { ScrollView as ScrollViewT } from 'react-native';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Button, C, Card, H, Row, Segmented, Stepper, Sub } from '../components/ui';
import { addDays, prettyDate, today, toISODate, uid, weekdayOf, weekStart, WEEKDAYS } from '../calc';
import { useStore } from '../store';
import type { Ride } from '../types';
import { addRide, fmtDuration, fmtKm, kcalFrom, summary } from './ride';
import { BIKE_PLAN, build4x4, buildSteps, DEFAULT_HARD_W, PLAN_NOTE, DEFAULT_HIIT, FOUR_ROUNDS, FourConfig, HiitConfig, REST_OPTIONS, StepKind, STEP_HINT, STEP_LABEL, suggestHardW, totalSec, zone } from './intervals';
import { clearWorkout, elapsedS, getWorkout, KCAL_GOAL, pauseWorkout, ripStats, running, startWorkout, stopWorkout, useWorkout } from './workout';
import { bikeRideOn, saveRideToHealth } from '../health';
import { fourSeries, isRecord, kcalSeries, ripAvgSeries, ripSeries, Series } from './progress';
import { checkBluetooth, clearLog, connect, discardRide, disconnect, scan, stopScan, takeRide, useBike } from './session';

const dash = (v: number | undefined, digits = 0) => (v === undefined || !Number.isFinite(v) ? '--' : v.toFixed(digits));

function Big({ label, value, unit, wide }: { label: string; value: string; unit: string; wide: boolean }) {
  return (
    <View style={{ width: wide ? '25%' : '50%', padding: 6 }}>
      <View style={{ backgroundColor: '#0F172A', borderRadius: 16, paddingVertical: wide ? 22 : 16, alignItems: 'center' }}>
        <Text style={{ color: '#94A3B8', fontSize: 15, fontWeight: '700', letterSpacing: 1 }}>{label}</Text>
        <Text style={{ color: '#fff', fontSize: wide ? 72 : 54, fontWeight: '800', fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        <Text style={{ color: '#94A3B8', fontSize: 15 }}>{unit}</Text>
      </View>
    </View>
  );
}

function Notice({ tone, title, body, action }: { tone: 'warn' | 'bad' | 'info'; title: string; body: string; action?: React.ReactNode }) {
  const bg = tone === 'bad' ? '#FEE2E2' : tone === 'warn' ? '#FEF3C7' : '#E0F2FE';
  const fg = tone === 'bad' ? '#991B1B' : tone === 'warn' ? '#92400E' : '#075985';
  return (
    <View style={{ backgroundColor: bg, borderRadius: 12, padding: 12, marginBottom: 12 }}>
      <Text style={{ color: fg, fontWeight: '800', fontSize: 16 }}>{title}</Text>
      <Text style={{ color: fg, marginTop: 2 }}>{body}</Text>
      {action}
    </View>
  );
}

function Stat({ label, value, wide }: { label: string; value: string; wide: boolean }) {
  return (
    <View style={{ width: wide ? '25%' : '50%', paddingVertical: 6, alignItems: 'center' }}>
      <Text style={{ color: C.sub, fontSize: 13, fontWeight: '700' }}>{label}</Text>
      <Text style={{ color: C.text, fontSize: wide ? 34 : 28, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

const when = (r: Ride) => {
  const t = new Date(r.startedAt);
  const h = t.getHours();
  return `${r.date === today() ? 'Today' : prettyDate(r.date)} · ${((h + 11) % 12) + 1}:${String(t.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

const STEP_COLOR: Record<StepKind, string> = {
  warm: '#16A34A',
  ramp: '#F59E0B',
  rip: '#DC2626',
  rest: '#2563EB',
  hard: '#EA580C',
  easy: '#2563EB',
  cool: '#0D9488',
};
const rangeText = (r: [number, number] | undefined, unit: string) => (r ? `${r[0]}–${r[1]} ${unit}` : '');
const WORKOUT_NAME = { rip: '🔥 Rip intervals', '4x4': '🫁 4×4 (VO2 max)', kcal: '🎯 300-calorie ride' } as const;

function Pill({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 }}>
      <Text style={{ color: '#fff', fontWeight: '800' }}>{title}</Text>
    </Pressable>
  );
}

/** A live number with a target: white when on target, with a nudge when it's below or above. */
function Live({ value, unit, range, wide, push }: { value: number | undefined; unit: string; range?: [number, number]; wide: boolean; push: boolean }) {
  const z = zone(value, range);
  const nudge = z === -1 ? '⬆️' : z === 1 && !push ? '⬇️' : z === 0 ? '✅' : '';
  return (
    <View style={{ alignItems: 'center', minWidth: 120 }}>
      <Text style={{ color: '#fff', fontSize: wide ? 48 : 34, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
        {dash(value)}
        <Text style={{ fontSize: 18 }}> {unit}</Text>
      </Text>
      {range ? (
        <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
          {nudge} 🎯 {push ? `${range[0]}+ ${unit}` : rangeText(range, unit)}
        </Text>
      ) : null}
    </View>
  );
}

/** The workout in progress: the whole panel is the step's colour, with a countdown you can read mid-effort. */
function WorkoutLive({ wide }: { wide: boolean }) {
  const w = useWorkout();
  const b = useBike();
  if (!running(w) || !w.config) return null;
  const live = b.phase === 'connected' && !b.stale;
  const paused = !!w.pausedAt;
  const buttons = (
    <Row style={{ gap: 8 }}>
      <Pill title={paused ? '▶️ Resume' : '⏸ Pause'} onPress={pauseWorkout} />
      <Pill title="⏹ End" onPress={stopWorkout} />
    </Row>
  );

  if (w.config.kind === 'kcal') {
    const goal = w.config.goal;
    const left = Math.max(0, goal - w.kcal);
    const mins = elapsedS(w) / 60;
    const rate = mins > 0.5 ? w.kcal / mins : 0; // kcal a minute so far
    const eta = rate > 0 ? Math.ceil(left / rate) : null;
    return (
      <View style={{ backgroundColor: '#7C3AED', borderRadius: 20, padding: wide ? 24 : 16, marginBottom: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: '#fff', fontSize: wide ? 30 : 22, fontWeight: '900', letterSpacing: 2 }}>300-CALORIE RIDE</Text>
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>{fmtDuration(elapsedS(w))}</Text>
        </Row>
        <Text style={{ color: '#fff', fontSize: wide ? 180 : 120, fontWeight: '900', textAlign: 'center', fontVariant: ['tabular-nums'], lineHeight: wide ? 190 : 130 }}>
          {paused ? '⏸' : Math.ceil(left)}
        </Text>
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
          {paused ? 'Paused' : !b.ride ? 'Start pedalling: calories count from your first stroke.' : 'calories to go'}
        </Text>
        <Text style={{ color: '#fff', fontSize: 16, textAlign: 'center', marginTop: 4 }}>
          {eta ? `About ${eta} min left at this pace` : 'Steady 80–95 rpm works well.'}
        </Text>
        <Row style={{ justifyContent: 'center', gap: wide ? 48 : 24, marginTop: 10 }}>
          <Live value={live ? b.metrics.powerW : undefined} unit="W" wide={wide} push={false} />
          <Live value={live ? b.metrics.cadenceRpm : undefined} unit="rpm" range={[80, 95]} wide={wide} push={false} />
        </Row>
        <View style={{ height: 10, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 5, marginTop: 14, overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, (w.kcal / goal) * 100)}%`, height: 10, backgroundColor: '#fff' }} />
        </View>
        <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
          <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
            {Math.floor(w.kcal)} of {goal} kcal
          </Text>
          {buttons}
        </Row>
      </View>
    );
  }

  const pos = w.pos;
  if (!pos?.step) return null;
  const st = pos.step;
  const secs = Math.ceil(pos.left);
  const flash = secs <= 3 && st.kind !== 'rip' && st.kind !== 'hard' && Math.floor(pos.left * 2) % 2 === 0; // last 3 s before the next step
  const total = totalSec(w.steps);
  const doneS = total - w.steps.slice(pos.index).reduce((n, x) => n + x.sec, 0) + (st.sec - pos.left);
  const rounds = w.config.kind === 'rip' ? w.config.rounds : FOUR_ROUNDS;
  const push = st.kind === 'rip' || st.kind === 'ramp'; // all-out: more is fine
  return (
    <View style={{ backgroundColor: STEP_COLOR[st.kind], opacity: flash ? 0.75 : 1, borderRadius: 20, padding: wide ? 24 : 16, marginBottom: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: '#fff', fontSize: wide ? 30 : 22, fontWeight: '900', letterSpacing: 2 }}>{STEP_LABEL[st.kind]}</Text>
        <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>{st.round ? `Round ${st.round} of ${rounds}` : ''}</Text>
      </Row>
      <Text style={{ color: '#fff', fontSize: wide ? 190 : 120, fontWeight: '900', textAlign: 'center', fontVariant: ['tabular-nums'], lineHeight: wide ? 200 : 130 }}>
        {paused ? '⏸' : secs > 60 ? fmtDuration(secs) : secs}
      </Text>
      <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center' }}>{paused ? 'Paused' : STEP_HINT[st.kind]}</Text>
      <Row style={{ justifyContent: 'center', gap: wide ? 48 : 24, marginTop: 10 }}>
        <Live value={live ? b.metrics.powerW : undefined} unit="W" range={st.target?.w} wide={wide} push={push} />
        <Live value={live ? b.metrics.cadenceRpm : undefined} unit="rpm" range={st.target?.rpm} wide={wide} push={push} />
      </Row>
      {!live ? <Text style={{ color: '#fff', textAlign: 'center', marginTop: 4 }}>Connect the bike to record your watts.</Text> : null}
      <View style={{ height: 8, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 4, marginTop: 14, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(100, (doneS / total) * 100)}%`, height: 8, backgroundColor: '#fff' }} />
      </View>
      <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700', flex: 1 }}>
          {pos.next ? `Next: ${STEP_LABEL[pos.next.kind]} ${pos.next.sec >= 60 ? fmtDuration(pos.next.sec) : `${pos.next.sec}s`}` : 'Last one!'}
        </Text>
        {buttons}
      </Row>
    </View>
  );
}

function RecordBanner({ text }: { text: string }) {
  return (
    <View style={{ backgroundColor: '#FEF3C7', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8 }}>
      <Text style={{ color: '#92400E', fontWeight: '800', fontSize: 16 }}>{text}</Text>
    </View>
  );
}

/** One workout's progress: the record as a big number, and recent sessions as bars (tap one for its date and value). */
function ProgressRow({ title, series, fmt, unit }: { title: string; series: Series; fmt: (v: number) => string; unit: string }) {
  const [sel, setSel] = React.useState<string | null>(null);
  const pts = series.points.slice(-8);
  if (!pts.length || !series.best) return null;
  const vals = pts.map((p) => p.value);
  const hi = Math.max(...vals);
  const lo = Math.min(...vals);
  // Lower is better for time: the fastest session gets the tallest bar.
  const h = (v: number) => {
    const span = hi - lo || 1;
    const t = series.higherIsBetter ? (v - lo) / span : (hi - v) / span;
    return 24 + t * 56;
  };
  const picked = pts.find((p) => p.id === sel) ?? pts[pts.length - 1];
  const latestIsBest = picked.id === series.best.id;
  return (
    <View style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>{title}</Text>
          <Sub>
            Record: {prettyDate(series.best.date)} · {pts.length} session{pts.length === 1 ? '' : 's'} shown
          </Sub>
        </View>
        <Text style={{ fontSize: 34, fontWeight: '800', color: C.text, fontVariant: ['tabular-nums'] }}>
          {fmt(series.best.value)}
          <Text style={{ fontSize: 15, color: C.sub }}> {unit}</Text>
        </Text>
      </Row>
      <Row style={{ alignItems: 'flex-end', gap: 2, height: 96, marginTop: 8 }}>
        {pts.map((p) => {
          const isBest = p.id === series.best!.id;
          const on = p.id === picked.id;
          return (
            <Pressable key={p.id} onPress={() => setSel(p.id)} hitSlop={6} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: 96 }}>
              {isBest ? <Text style={{ fontSize: 11, color: C.text, fontWeight: '700' }}>{fmt(p.value)}</Text> : null}
              <View
                style={{
                  width: '70%',
                  maxWidth: 28,
                  height: h(p.value),
                  backgroundColor: C.primary,
                  opacity: on ? 1 : 0.55,
                  borderTopLeftRadius: 4,
                  borderTopRightRadius: 4,
                }}
              />
            </Pressable>
          );
        })}
      </Row>
      <Sub style={{ marginTop: 4 }}>
        {prettyDate(picked.date)}: {fmt(picked.value)} {unit}
        {latestIsBest ? ' 🏆' : ''}
      </Sub>
    </View>
  );
}

/** Records and recent sessions for each workout. */
function ProgressCard() {
  const { data } = useStore();
  const rides = data.rides ?? [];
  const rip = ripSeries(rides);
  const ripAvg = ripAvgSeries(rides);
  const four = fourSeries(rides);
  const kcal = kcalSeries(rides, KCAL_GOAL);
  if (!rip.points.length && !four.points.length && !kcal.points.length) return null;
  return (
    <Card>
      <H>🏆 Progress</H>
      <Sub style={{ marginBottom: 4 }}>Your records and recent sessions. Tap a bar for that day.</Sub>
      <ProgressRow title="🔥 Rip: average watts" series={ripAvg} fmt={(v) => `${v}`} unit="W" />
      <ProgressRow title="🔥 Rip: best peak" series={rip} fmt={(v) => `${v}`} unit="W" />
      <ProgressRow title="🫁 4×4: average hard watts" series={four} fmt={(v) => `${v}`} unit="W" />
      <ProgressRow title="🎯 Fastest 300 calories" series={kcal} fmt={(v) => fmtDuration(v)} unit="" />
    </Card>
  );
}

/** Pick one of the three workouts and set it up, or see how it went. */
function WorkoutCard() {
  const { data, update } = useStore();
  const w = useWorkout();
  const date = today();
  const planned = BIKE_PLAN[weekdayOf(date)];
  // Today's planned workout is picked unless you chose another one today.
  const kind = (data.bikeWorkoutOn === date ? data.bikeWorkout : undefined) ?? planned ?? data.bikeWorkout ?? 'rip';
  const rip: HiitConfig = { ...DEFAULT_HIIT, ...(data.bikeHiit ?? {}) };
  const suggested = suggestHardW(data.rides ?? []);
  const four: FourConfig = { hardW: data.bike4x4?.hardW ?? suggested ?? DEFAULT_HARD_W, warmup: data.bike4x4?.warmup ?? true };
  const setRip = (p: Partial<HiitConfig>) => update((d) => ({ ...d, bikeHiit: { ...rip, ...p } }));
  const setFour = (p: Partial<FourConfig>) => update((d) => ({ ...d, bike4x4: { ...four, ...p } }));
  if (running(w)) return null;

  if (w.finished && w.config) {
    const c = w.config;
    const rides = data.rides ?? [];
    if (c.kind === 'kcal') {
      const hit = w.kcal >= c.goal;
      const ks = kcalSeries(rides, c.goal);
      const secs = Math.round(elapsedS(w));
      return (
        <Card style={{ borderWidth: 2, borderColor: '#7C3AED' }}>
          {hit && isRecord(ks, secs) ? <RecordBanner text={`🏆 New record: ${fmtDuration(secs)} (was ${fmtDuration(ks.best!.value)})`} /> : null}
          <H>{hit ? `🎉 ${c.goal} calories burned` : `🎯 ${Math.floor(w.kcal)} of ${c.goal} calories`}</H>
          <Sub>
            {fmtDuration(elapsedS(w))} · {hit ? 'Goal done. Tap 🏁 Finish & save to keep the ride.' : 'Ended early. It’s saved with the ride when you tap 🏁 Finish & save.'}
          </Sub>
          <Button small kind="ghost" title="Close" onPress={clearWorkout} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
        </Card>
      );
    }
    const stats = ripStats(w);
    const best = Math.max(0, ...stats.map((x) => x.peakW ?? 0));
    const hardAvgs = stats.map((x) => x.avgW).filter((x): x is number => x !== null);
    const hardAvg = hardAvgs.length ? Math.round(hardAvgs.reduce((a, b) => a + b, 0) / hardAvgs.length) : null;
    const records =
      c.kind === 'rip'
        ? [
            { s: ripSeries(rides), v: best || null, what: 'peak' },
            { s: ripAvgSeries(rides), v: hardAvg, what: 'average' },
          ]
        : [{ s: fourSeries(rides), v: hardAvg, what: 'average hard' }];
    return (
      <Card style={{ borderWidth: 2, borderColor: STEP_COLOR[c.kind === 'rip' ? 'rip' : 'hard'] }}>
        {records
          .filter((x) => isRecord(x.s, x.v))
          .map((x) => (
            <RecordBanner key={x.what} text={`🏆 New record: ${x.v} W ${x.what} (was ${x.s.best!.value} W)`} />
          ))}
        <H>{c.kind === 'rip' ? '🔥 Rip intervals done' : '🫁 4×4 done'}</H>
        {stats.length ? (
          stats.map((x) => (
            <Row key={x.round} style={{ justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.line }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>
                {c.kind === 'rip' && x.peakW && x.peakW === best ? '🏆 ' : ''}Round {x.round}
              </Text>
              <Text style={{ fontSize: 15, color: C.text, fontVariant: ['tabular-nums'] }}>
                {c.kind === 'rip' ? (
                  <>
                    peak <Text style={{ fontWeight: '800' }}>{x.peakW ?? '--'} W</Text> · avg {x.avgW ?? '--'} W
                  </>
                ) : (
                  <>
                    avg <Text style={{ fontWeight: '800' }}>{x.avgW ?? '--'} W</Text> · 🎯 {x.onTarget ?? '--'}% on target
                  </>
                )}{' '}
                · {x.avgRpm ?? '--'} rpm
              </Text>
            </Row>
          ))
        ) : (
          <Sub>No watts were recorded (the bike wasn’t connected).</Sub>
        )}
        {c.kind === '4x4' && stats.length ? (
          <Sub style={{ marginTop: 6 }}>
            {stats.every((x) => (x.avgW ?? 0) >= four.hardW * 0.98)
              ? `Strong: held it every round. Try ${four.hardW + 5} W next time.`
              : 'Keep the same target next time and aim to hold it all 4 rounds.'}
          </Sub>
        ) : null}
        <Sub style={{ marginTop: 6 }}>Saved with the ride when you tap 🏁 Finish & save.</Sub>
        <Button small kind="ghost" title="Close" onPress={clearWorkout} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
      </Card>
    );
  }

  const ripTotal = totalSec(buildSteps(rip));
  const fourTotal = totalSec(build4x4(four));
  const fourSteps = build4x4(four);
  const hard = fourSteps.find((x) => x.kind === 'hard')!;
  const easy = fourSteps.find((x) => x.kind === 'easy')!;
  return (
    <Card>
      <H>💪 Workouts</H>
      <Sub style={{ marginBottom: 8 }}>
        {planned ? `Today’s plan: ${WORKOUT_NAME[planned]} (${PLAN_NOTE[planned]})` : 'No bike planned today. Any workout still counts.'}
      </Sub>
      <Segmented
        options={[
          { value: 'rip', label: '🔥 Rip' },
          { value: '4x4', label: '🫁 4×4' },
          { value: 'kcal', label: '🎯 300 kcal' },
        ]}
        value={kind}
        onChange={(v) => update((d) => ({ ...d, bikeWorkout: v, bikeWorkoutOn: date }))}
      />
      <Text style={{ fontSize: 17, fontWeight: '800', color: C.text, marginTop: 12 }}>{WORKOUT_NAME[kind]}</Text>
      {kind === 'rip' ? (
        <>
          <Sub style={{ marginBottom: 8 }}>
            Each round: 5 s ramp up (100–120 rpm) → 20 s all-out rip (110+ rpm, max watts) → easy break (70–85 rpm). {rip.warmup ? '2 min warm-up and cool-down. ' : ''}
            Total {fmtDuration(ripTotal)}.
          </Sub>
          <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>Rounds</Text>
            <Stepper label={`${rip.rounds}`} onMinus={() => setRip({ rounds: Math.max(2, rip.rounds - 1) })} onPlus={() => setRip({ rounds: Math.min(20, rip.rounds + 1) })} />
          </Row>
          <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, marginBottom: 4 }}>Break</Text>
          <Segmented options={REST_OPTIONS.map((n) => ({ value: n, label: `${n}s` }))} value={rip.restS} onChange={(v) => setRip({ restS: v })} />
          <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>Warm-up and cool-down</Text>
            <Segmented options={[{ value: 1, label: 'On' }, { value: 0, label: 'Off' }]} value={rip.warmup ? 1 : 0} onChange={(v) => setRip({ warmup: v === 1 })} />
          </Row>
          <Button title="🔥 Start" onPress={() => startWorkout({ kind: 'rip', ...rip })} style={{ marginTop: 12 }} />
        </>
      ) : kind === '4x4' ? (
        <>
          <Sub style={{ marginBottom: 8 }}>
            The classic VO2 max workout: 4 rounds of 4 minutes hard ({rangeText(hard.target?.w, 'W')}, {rangeText(hard.target?.rpm, 'rpm')}) with 3 minutes easy (
            {rangeText(easy.target?.w, 'W')}, {rangeText(easy.target?.rpm, 'rpm')}). Hard should feel like you could only just hold it for all 4 minutes.{' '}
            {four.warmup ? '5 min warm-up and cool-down. ' : ''}Total {fmtDuration(fourTotal)}.
          </Sub>
          <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>Hard watts</Text>
            <Stepper label={`${four.hardW} W`} onMinus={() => setFour({ hardW: Math.max(50, four.hardW - 5) })} onPlus={() => setFour({ hardW: Math.min(600, four.hardW + 5) })} />
          </Row>
          <Sub style={{ marginBottom: 8 }}>
            {suggested
              ? `Suggested ${suggested} W: 90% of your best 4 minutes in a saved ride.`
              : 'No 4-minute effort saved yet, so this starts at 150 W. If round 1 feels too easy or too hard, change it next time.'}
          </Sub>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>Warm-up and cool-down</Text>
            <Segmented options={[{ value: 1, label: 'On' }, { value: 0, label: 'Off' }]} value={four.warmup ? 1 : 0} onChange={(v) => setFour({ warmup: v === 1 })} />
          </Row>
          <Button title="🫁 Start" onPress={() => startWorkout({ kind: '4x4', ...four })} style={{ marginTop: 12 }} />
        </>
      ) : (
        <>
          <Sub style={{ marginBottom: 8 }}>
            Ride at your own pace until you’ve burned {KCAL_GOAL} calories (worked out from your watts). Shows calories to go and about how long is left. Steady
            80–95 rpm works well.
          </Sub>
          <Button title="🎯 Start" onPress={() => startWorkout({ kind: 'kcal', goal: KCAL_GOAL })} style={{ marginTop: 4 }} />
        </>
      )}
    </Card>
  );
}

/** This week's plan (Tue 4x4, Fri Rip, Sun 300 calories) and which are done: a saved ride with that workout that day. */
function WeekPlan() {
  const { data, update } = useStore();
  const [checking, setChecking] = React.useState<string | null>(null);
  const date = today();
  const mon = weekStart(date);
  const days = [1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i)); // Tue..Sun
  return (
    <Card>
      <H>📅 This week</H>
      {days
        .filter((d) => BIKE_PLAN[weekdayOf(d)])
        .map((d) => {
          const k = BIKE_PLAN[weekdayOf(d)]!;
          const rides = (data.rides ?? []).filter((r) => r.date === d);
          const did = rides.some((r) => r.hiit?.kind === k && (k !== 'kcal' || (r.hiit.kcal ?? 0) >= KCAL_GOAL)) || !!data.bikeDone?.[d];
          const other = !did && rides.length > 0;
          const mark = did ? '✅' : other ? '🟡' : d < date ? '❌' : d === date ? '👉' : '·';
          return (
            <Row key={d} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
              <Text style={{ fontSize: 15, fontWeight: d === date ? '800' : '600', color: C.text }}>
                {mark} {WEEKDAYS[weekdayOf(d)]}
              </Text>
              <Sub>
                {WORKOUT_NAME[k]} · {PLAN_NOTE[k]}
                {other ? ' (rode, different workout)' : ''}
                {data.bikeDone?.[d] && !rides.length ? ` (${data.bikeDone[d].type}, ${data.bikeDone[d].minutes} min in Health)` : ''}
              </Sub>
            </Row>
          );
        })}
      {BIKE_PLAN[weekdayOf(date)] && !data.bikeDone?.[date] ? (
        <>
          <Button
            small
            kind="ghost"
            title="🔄 Check Apple Health for today’s ride"
            onPress={() => {
              setChecking('Checking…');
              bikeRideOn(date)
                .then((w) => {
                  if (w) update((x) => ({ ...x, bikeDone: { ...(x.bikeDone ?? {}), [date]: w } }));
                  setChecking(w ? `Found: ${w.type}, ${w.minutes} min (${w.source})` : 'No ride of 10+ minutes in Apple Health yet today. It can take a few minutes to sync from the iPad.');
                })
                .catch(() => setChecking('Couldn’t read Apple Health.'));
            }}
            style={{ alignSelf: 'flex-start', marginTop: 6 }}
          />
          {checking ? <Sub style={{ marginTop: 4 }}>{checking}</Sub> : null}
        </>
      ) : null}
      <Sub style={{ marginTop: 6 }}>🔒 4:30 PM lock on these days until the ride is in Apple Health.</Sub>
    </Card>
  );
}

/** Save finished rides to Apple Health (once: skipped when Health already has a workout for the same time). */
function HealthCard() {
  const { data, update } = useStore();
  const on = data.bikeToHealth !== false;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H>❤️ Save rides to Apple Health</H>
        <Segmented options={[{ value: 1, label: 'On' }, { value: 0, label: 'Off' }]} value={on ? 1 : 0} onChange={(v) => update((d) => ({ ...d, bikeToHealth: v === 1 }))} />
      </Row>
      <Sub>
        {on
          ? 'Finished rides go to Apple Health as a workout with calories and distance, so they sync to your iPhone and count in your daily calories. Never twice: if Health already has a workout for the same time (like one from your Watch), the ride isn’t added again.'
          : 'Rides stay in this app only.'}
      </Sub>
    </Card>
  );
}

function RideHistory({ wide }: { wide: boolean }) {
  const { data, update } = useStore();
  const [open, setOpen] = React.useState<string | null>(null);
  const rides = [...(data.rides ?? [])].reverse();
  if (!rides.length) return null;
  const total = rides.reduce((a, r) => ({ s: a.s + r.movingS, m: a.m + r.distanceM, k: a.k + (r.kcal ?? 0) }), { s: 0, m: 0, k: 0 });
  const remove = (r: Ride) =>
    Alert.alert('Delete this ride?', when(r), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => update((d) => ({ ...d, rides: (d.rides ?? []).filter((x) => x.id !== r.id) })) },
    ]);
  return (
    <Card>
      <H>📈 Rides</H>
      <Sub style={{ marginBottom: 6 }}>
        {rides.length} ride{rides.length === 1 ? '' : 's'} · {fmtDuration(total.s)} · {fmtKm(total.m)} km · {Math.round(total.k)} kcal
      </Sub>
      {rides.map((r, i) => (
        <Pressable key={r.id} onPress={() => setOpen(open === r.id ? null : r.id)} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.text, flex: 1 }}>{when(r)}</Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.primary }}>{fmtDuration(r.movingS)}</Text>
          </Row>
          <Sub>
            {fmtKm(r.distanceM)} km · {r.kcal ?? '--'} kcal · avg {r.avgPowerW ?? '--'} W
            {r.hiit?.kind === '4x4'
              ? ` · 🫁 4×4`
              : r.hiit?.kind === 'kcal'
                ? ` · 🎯 ${r.hiit.kcal} kcal ride`
                : r.hiit
                  ? ` · 🔥 ${r.hiit.rips.length} rips, best ${Math.max(0, ...r.hiit.rips.map((x) => x.peakW ?? 0))} W`
                  : ''}
            {r.health === 'saved' ? ' · ❤️ in Health' : r.health === 'duplicate' ? ' · ❤️ already in Health' : ''}
          </Sub>
          {open === r.id ? (
            <View style={{ marginTop: 6 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                <Stat wide={wide} label="AVG CADENCE" value={`${r.avgCadenceRpm ?? '--'}`} />
                <Stat wide={wide} label="AVG SPEED" value={`${r.avgSpeedKmh ?? '--'}`} />
                <Stat wide={wide} label="AVG WATTS" value={`${r.avgPowerW ?? '--'}`} />
                <Stat wide={wide} label="MAX WATTS" value={`${r.maxPowerW ?? '--'}`} />
              </View>
              <Button small kind="ghost" title="Delete ride" onPress={() => remove(r)} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
            </View>
          ) : null}
        </Pressable>
      ))}
    </Card>
  );
}

export function BikeScreen() {
  const s = useBike();
  const { data, update } = useStore();
  const save = () => {
    const t = takeRide();
    if (!t) return;
    const r = summary(t.ride, uid(), toISODate(new Date(t.ride.startedAt)), Date.now(), t.device);
    if (r.movingS < 10) return; // a few seconds of pedal bumps isn't a ride
    const w = getWorkout();
    const c = w.config;
    const rips = ripStats(w);
    if (c?.kind === 'rip' && rips.length) r.hiit = { kind: 'rip', rounds: c.rounds, restS: c.restS, rips };
    if (c?.kind === '4x4' && rips.length) r.hiit = { kind: '4x4', rounds: FOUR_ROUNDS, restS: 180, rips };
    if (c?.kind === 'kcal' && w.kcal > 0) r.hiit = { kind: 'kcal', rounds: 0, restS: 0, rips: [], kcal: Math.round(w.kcal), secs: Math.round(elapsedS(w)) };
    if (w.finished) clearWorkout();
    const toHealth = data.bikeToHealth !== false;
    update((d) => ({ ...d, rides: addRide(d.rides ?? [], { ...r, health: toHealth ? undefined : 'off' }) }));
    if (toHealth)
      saveRideToHealth({ ...r, hiit: r.hiit?.kind === 'rip' || r.hiit?.kind === '4x4' ? r.hiit : undefined }).then((h) => {
        if (h.result === 'unavailable') return;
        update((d) => ({ ...d, rides: (d.rides ?? []).map((x) => (x.id === r.id ? { ...x, health: h.result as 'saved' | 'duplicate' | 'failed' } : x)) }));
      });
  };
  const confirmDiscard = () =>
    Alert.alert('Discard this ride?', 'It won’t be saved.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: discardRide },
    ]);
  const { width } = useWindowDimensions();
  const wide = width >= 700; // iPad: four numbers in a row
  const logRef = useRef<React.ComponentRef<typeof ScrollViewT>>(null);

  useEffect(() => {
    checkBluetooth();
  }, []);

  const live = s.phase === 'connected';
  const m = s.metrics;

  let notice: React.ReactNode = null;
  if (s.bt === 'off')
    notice = <Notice tone="bad" title="Bluetooth is off" body="Turn Bluetooth on in Control Centre or Settings, then tap Scan." />;
  else if (s.bt === 'unauthorized')
    notice = (
      <Notice
        tone="bad"
        title="Bluetooth permission denied"
        body="My Diet isn’t allowed to use Bluetooth. Turn it on in Settings → My Diet → Bluetooth."
        action={<Button small kind="ghost" title="Open Settings" onPress={() => Linking.openSettings()} style={{ marginTop: 8, alignSelf: 'flex-start' }} />}
      />
    );
  else if (s.bt === 'unsupported')
    notice = <Notice tone="bad" title="Bluetooth not available" body={s.error ?? 'This device can’t use Bluetooth bikes.'} />;
  else if (s.phase === 'dropped')
    notice = (
      <Notice
        tone="bad"
        title="Connection dropped"
        body={`Lost ${s.device?.name ?? 'the bike'}. Check QZ is still open on your iPhone and close to the iPad.`}
        action={s.device ? <Button small title="Reconnect" onPress={() => connect(s.device!)} style={{ marginTop: 8, alignSelf: 'flex-start' }} /> : null}
      />
    );
  else if (live && s.stale)
    notice = <Notice tone="warn" title="No data for 5 seconds" body="Start pedalling, or check QZ still shows the bike connected." />;
  else if (s.phase === 'idle' && s.scanned && !s.devices.length)
    notice = (
      <Notice
        tone="warn"
        title="Nothing found"
        body="No Fitness Machine (0x1826) nearby. Open QZ on your iPhone with the bike connected, keep it near the iPad, make sure nothing else (like Zwift) is connected to it, then scan again."
      />
    );
  else if (s.error) notice = <Notice tone="bad" title="Something went wrong" body={s.error} />;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ fontSize: 26, fontWeight: '800', color: C.text }}>🚴 Bike</Text>
        {live || s.phase === 'connecting' ? <Button small kind="danger" title="Disconnect" onPress={disconnect} /> : null}
      </Row>
      <Sub style={{ marginBottom: 12 }}>
        {live
          ? `Connected to ${s.device?.name}. The screen stays awake while you ride.`
          : s.phase === 'connecting'
            ? `Connecting to ${s.device?.name}…`
            : 'Connect to your bike through QZ on your iPhone (it shows up as a Bluetooth bike).'}
      </Sub>

      {notice}

      <WorkoutLive wide={wide} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, marginBottom: 12, opacity: live ? 1 : 0.5 }}>
        <Big wide={wide} label="CADENCE" value={dash(m.cadenceRpm)} unit="rpm" />
        <Big wide={wide} label="POWER" value={dash(m.powerW)} unit="watts" />
        <Big wide={wide} label="SPEED" value={dash(m.speedKmh, 1)} unit="km/h" />
        <Big wide={wide} label="RESISTANCE" value={dash(m.resistance)} unit="level" />
      </View>

      {s.ride ? (
        <Card style={{ borderWidth: 2, borderColor: live ? C.primary : C.line }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <H>{live ? '🚴 Riding' : '⏸️ Ride paused, not saved yet'}</H>
            <Text style={{ fontSize: wide ? 44 : 34, fontWeight: '800', color: C.text, fontVariant: ['tabular-nums'] }}>{fmtDuration(s.ride.movingS)}</Text>
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
            <Stat wide={wide} label="DISTANCE" value={`${fmtKm(s.ride.distanceM)} km`} />
            <Stat wide={wide} label="CALORIES" value={s.ride.hadPower ? `${Math.round(kcalFrom(s.ride.energyJ))}` : '--'} />
            <Stat wide={wide} label="AVG WATTS" value={s.ride.hadPower && s.ride.movingSamples ? `${Math.round(s.ride.powerSum / s.ride.movingSamples)}` : '--'} />
            <Stat wide={wide} label="MAX WATTS" value={s.ride.hadPower ? `${Math.round(s.ride.maxPowerW)}` : '--'} />
          </View>
          <Sub style={{ marginTop: 4 }}>
            {live
              ? 'The timer only counts while you pedal. Calories are worked out from your watts.'
              : 'Reconnect to keep going, or save it now.'}
          </Sub>
          <Row style={{ gap: 8, marginTop: 10 }}>
            <Button title="🏁 Finish & save" onPress={save} style={{ flex: 1 }} />
            <Button kind="ghost" title="Discard" onPress={confirmDiscard} />
          </Row>
        </Card>
      ) : live ? (
        <Card>
          <Sub>⏱️ Start pedalling and the ride starts on its own: timer, distance and calories.</Sub>
        </Card>
      ) : null}

      {!live && s.phase !== 'connecting' ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H>Bikes nearby</H>
            {s.phase === 'scanning' ? (
              <Row style={{ gap: 8 }}>
                <ActivityIndicator />
                <Button small kind="ghost" title="Stop" onPress={stopScan} />
              </Row>
            ) : (
              <Button small title="Scan" onPress={scan} />
            )}
          </Row>
          {s.devices.length ? (
            s.devices.map((d, i) => (
              <Pressable
                key={d.id}
                onPress={() => connect(d)}
                style={({ pressed }) => ({ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.6 : 1 })}
              >
                <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{d.name}</Text>
                <Sub>Tap to connect · signal {d.rssi} dBm</Sub>
              </Pressable>
            ))
          ) : (
            <Sub>{s.phase === 'scanning' ? 'Looking for Fitness Machine devices (0x1826)…' : 'Tap Scan to look for your bike.'}</Sub>
          )}
        </Card>
      ) : null}

      <WorkoutCard />

      <WeekPlan />

      <ProgressCard />

      <HealthCard />

      <RideHistory wide={wide} />

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H>Raw data</H>
          <Row style={{ gap: 6 }}>
            <Button small kind="ghost" title="Clear" onPress={clearLog} />
            <Button small kind="ghost" title="Copy" onPress={() => Clipboard.setStringAsync(s.log.join('\n'))} />
          </Row>
        </Row>
        <Sub style={{ marginBottom: 6 }}>Every Indoor Bike Data packet in hex, newest at the bottom.</Sub>
        <ScrollView
          ref={logRef}
          style={{ maxHeight: 220, backgroundColor: '#0F172A', borderRadius: 8, padding: 8 }}
          onContentSizeChange={() => logRef.current?.scrollToEnd({ animated: false })}
          nestedScrollEnabled
        >
          <Text selectable style={{ color: '#A7F3D0', fontFamily: 'Menlo', fontSize: 12 }}>
            {s.log.length ? s.log.join('\n') : 'Nothing yet.'}
          </Text>
        </ScrollView>
      </Card>
    </ScrollView>
  );
}
