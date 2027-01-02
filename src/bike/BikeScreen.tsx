// Bike tab, Phase 1: connect to an FTMS bike (QZ rebroadcasting the Echelon EX5) and show live numbers.
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useRef } from 'react';
import type { ScrollView as ScrollViewT } from 'react-native';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Button, C, Card, H, Row, Segmented, Stepper, Sub } from '../components/ui';
import { prettyDate, today, toISODate, uid } from '../calc';
import { useStore } from '../store';
import type { Ride } from '../types';
import { addRide, fmtDuration, fmtKm, kcalFrom, summary } from './ride';
import { DEFAULT_HIIT, HiitConfig, REST_OPTIONS, StepKind, STEP_HINT, STEP_LABEL, totalSec, buildSteps } from './intervals';
import { clearWorkout, getWorkout, pauseWorkout, ripStats, running, startWorkout, stopWorkout, useWorkout } from './workout';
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

const STEP_COLOR: Record<StepKind, string> = { warm: '#16A34A', ramp: '#F59E0B', rip: '#DC2626', rest: '#2563EB', cool: '#0D9488' };

/** The rip interval in progress: the whole panel is the step's colour, with a countdown you can read mid-sprint. */
function HiitLive({ wide }: { wide: boolean }) {
  const w = useWorkout();
  const b = useBike();
  const pos = w.pos;
  if (!running(w) || !pos?.step) return null;
  const st = pos.step;
  const secs = Math.ceil(pos.left);
  const flash = secs <= 3 && st.kind !== 'rip' && Math.floor(pos.left * 2) % 2 === 0; // last 3 s before the next step
  const total = totalSec(w.steps);
  const doneS = total - w.steps.slice(pos.index).reduce((n, x) => n + x.sec, 0) + (st.sec - pos.left);
  const rounds = w.config?.rounds ?? 0;
  const live = b.phase === 'connected' && !b.stale;
  return (
    <View style={{ backgroundColor: STEP_COLOR[st.kind], opacity: flash ? 0.75 : 1, borderRadius: 20, padding: wide ? 24 : 16, marginBottom: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: '#fff', fontSize: wide ? 30 : 22, fontWeight: '900', letterSpacing: 2 }}>{STEP_LABEL[st.kind]}</Text>
        <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>{st.round ? `Round ${st.round} of ${rounds}` : ''}</Text>
      </Row>
      <Text style={{ color: '#fff', fontSize: wide ? 200 : 130, fontWeight: '900', textAlign: 'center', fontVariant: ['tabular-nums'], lineHeight: wide ? 210 : 140 }}>
        {w.pausedAt ? '⏸' : secs}
      </Text>
      <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center' }}>{w.pausedAt ? 'Paused' : STEP_HINT[st.kind]}</Text>
      <Row style={{ justifyContent: 'center', gap: wide ? 48 : 28, marginTop: 10 }}>
        <Text style={{ color: '#fff', fontSize: wide ? 44 : 32, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
          {live ? dash(b.metrics.powerW) : '--'}
          <Text style={{ fontSize: 18 }}> W</Text>
        </Text>
        <Text style={{ color: '#fff', fontSize: wide ? 44 : 32, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
          {live ? dash(b.metrics.cadenceRpm) : '--'}
          <Text style={{ fontSize: 18 }}> rpm</Text>
        </Text>
      </Row>
      {!live ? <Text style={{ color: '#fff', textAlign: 'center', marginTop: 4 }}>Connect the bike to record your watts.</Text> : null}
      <View style={{ height: 8, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 4, marginTop: 14, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(100, (doneS / total) * 100)}%`, height: 8, backgroundColor: '#fff' }} />
      </View>
      <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>{pos.next ? `Next: ${STEP_LABEL[pos.next.kind]} ${pos.next.sec}s` : 'Last one!'}</Text>
        <Row style={{ gap: 8 }}>
          <Pressable onPress={pauseWorkout} style={{ backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{w.pausedAt ? '▶️ Resume' : '⏸ Pause'}</Text>
          </Pressable>
          <Pressable onPress={stopWorkout} style={{ backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>⏹ End</Text>
          </Pressable>
        </Row>
      </Row>
    </View>
  );
}

/** Set up rip intervals, or see how each rip went once they're done. */
function HiitCard() {
  const { data, update } = useStore();
  const w = useWorkout();
  const cfg: HiitConfig = { ...DEFAULT_HIIT, ...(data.bikeHiit ?? {}) };
  const setCfg = (p: Partial<HiitConfig>) => update((d) => ({ ...d, bikeHiit: { ...cfg, ...p } }));
  if (running(w)) return null;
  if (w.finished) {
    const stats = ripStats(w);
    const best = Math.max(0, ...stats.map((x) => x.peakW ?? 0));
    return (
      <Card style={{ borderWidth: 2, borderColor: STEP_COLOR.rip }}>
        <H>🔥 Rip intervals done</H>
        {stats.length ? (
          stats.map((x) => (
            <Row key={x.round} style={{ justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.line }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>
                {x.peakW && x.peakW === best ? '🏆 ' : ''}Round {x.round}
              </Text>
              <Text style={{ fontSize: 15, color: C.text, fontVariant: ['tabular-nums'] }}>
                peak <Text style={{ fontWeight: '800' }}>{x.peakW ?? '--'} W</Text> · avg {x.avgW ?? '--'} W · {x.avgRpm ?? '--'} rpm
              </Text>
            </Row>
          ))
        ) : (
          <Sub>No watts were recorded (the bike wasn’t connected during the rips).</Sub>
        )}
        <Sub style={{ marginTop: 6 }}>These are saved with the ride when you tap 🏁 Finish & save.</Sub>
        <Button small kind="ghost" title="Close" onPress={clearWorkout} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
      </Card>
    );
  }
  const total = totalSec(buildSteps(cfg));
  return (
    <Card>
      <H>🔥 Rip intervals</H>
      <Sub style={{ marginBottom: 8 }}>
        Each round: 5 s ramp up → 20 s all-out rip → break. {cfg.warmup ? '2 min warm-up and cool-down. ' : ''}Total {Math.floor(total / 60)}:{String(total % 60).padStart(2, '0')}.
      </Sub>
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>Rounds</Text>
        <Stepper label={`${cfg.rounds}`} onMinus={() => setCfg({ rounds: Math.max(2, cfg.rounds - 1) })} onPlus={() => setCfg({ rounds: Math.min(20, cfg.rounds + 1) })} />
      </Row>
      <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, marginBottom: 4 }}>Break</Text>
      <Segmented options={REST_OPTIONS.map((n) => ({ value: n, label: `${n}s` }))} value={cfg.restS} onChange={(v) => setCfg({ restS: v })} />
      <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>Warm-up and cool-down</Text>
        <Segmented options={[{ value: 1, label: 'On' }, { value: 0, label: 'Off' }]} value={cfg.warmup ? 1 : 0} onChange={(v) => setCfg({ warmup: v === 1 })} />
      </Row>
      <Button title="🔥 Start" onPress={() => startWorkout(cfg)} style={{ marginTop: 12 }} />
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
            {r.hiit ? ` · 🔥 ${r.hiit.rips.length} rips, best ${Math.max(0, ...r.hiit.rips.map((x) => x.peakW ?? 0))} W` : ''}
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
  const { update } = useStore();
  const save = () => {
    const t = takeRide();
    if (!t) return;
    const r = summary(t.ride, uid(), toISODate(new Date(t.ride.startedAt)), Date.now(), t.device);
    if (r.movingS < 10) return; // a few seconds of pedal bumps isn't a ride
    const w = getWorkout();
    const rips = ripStats(w);
    if (w.config && rips.length) r.hiit = { rounds: w.config.rounds, restS: w.config.restS, rips };
    if (w.finished) clearWorkout();
    update((d) => ({ ...d, rides: addRide(d.rides ?? [], r) }));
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

      <HiitLive wide={wide} />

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

      <HiitCard />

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
