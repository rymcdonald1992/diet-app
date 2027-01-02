// Bike tab, Phase 1: connect to an FTMS bike (QZ rebroadcasting the Echelon EX5) and show live numbers.
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useRef } from 'react';
import type { ScrollView as ScrollViewT } from 'react-native';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Button, C, Card, H, Row, Sub } from '../components/ui';
import { checkBluetooth, clearLog, connect, disconnect, scan, stopScan, useBike } from './session';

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

export function BikeScreen() {
  const s = useBike();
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

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, marginBottom: 12, opacity: live ? 1 : 0.5 }}>
        <Big wide={wide} label="CADENCE" value={dash(m.cadenceRpm)} unit="rpm" />
        <Big wide={wide} label="POWER" value={dash(m.powerW)} unit="watts" />
        <Big wide={wide} label="SPEED" value={dash(m.speedKmh, 1)} unit="km/h" />
        <Big wide={wide} label="RESISTANCE" value={dash(m.resistance)} unit="level" />
      </View>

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
