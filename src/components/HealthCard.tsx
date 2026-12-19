import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { avgStepActive7 } from '../calc';
import { connectHealth, readActiveEnergy } from '../health';
import { useStore } from '../store';
import { Button, C, Card, H, Row, Sub } from './ui';

/** Me tab: connect Apple Health so the calorie target uses real active calories. */
export function HealthCard() {
  const { data, update } = useStore();
  const h = data.health;
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const r = await readActiveEnergy();
    if (r) {
      const { sleepChecked, ...reading } = r;
      update((d) => {
        // Nights just re-read replace what was saved, so an old nap-as-bedtime entry gets dropped.
        const sleep = { ...d.health.sleep };
        for (const n of sleepChecked) delete sleep[n];
        return {
          ...d,
          health: {
            ...d.health,
            ...reading,
            steps: { ...d.health.steps, ...r.steps },
            active: { ...(d.health.active ?? {}), ...r.active },
            resting: { ...(d.health.resting ?? {}), ...r.resting },
            sleep: { ...sleep, ...r.sleep },
            updatedAt: new Date().toISOString(),
          },
        };
      });
    }
    return r;
  };

  const connect = async () => {
    setBusy(true);
    try {
      const ok = await connectHealth();
      if (!ok) {
        Alert.alert('Apple Health isn’t available here', 'It works in the installed app on your iPhone (TestFlight).');
        return;
      }
      update((d) => ({ ...d, health: { ...d.health, connected: true } }));
      const r = await refresh();
      if (r && r.avgActive7 === null && r.todayActive === 0) {
        Alert.alert(
          'No activity data yet',
          'If you just allowed access, give it a moment. If you tapped “Don’t Allow”, turn it on in the Health app → your profile → Apps → My Diet.'
        );
      }
    } catch {
      Alert.alert('Couldn’t connect to Apple Health', 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <H>❤️ Apple Health</H>
      {!h.connected ? (
        <>
          <Sub style={{ marginBottom: 10 }}>
            Use the calories your iPhone or Apple Watch actually measures, instead of the activity-level guess. The app only reads
            Active Energy and never writes anything.
          </Sub>
          <Button title={busy ? 'Connecting…' : 'Connect Apple Health'} onPress={connect} disabled={busy} />
        </>
      ) : (
        <>
          <Row style={{ gap: 12, marginBottom: 8 }}>
            <Stat label="Apple active today" value={h.todayActive !== null ? `${h.todayActive}` : '—'} />
            <Stat label="Apple 7-day avg" value={h.avgActive7 !== null ? `${h.avgActive7}` : '—'} />
          </Row>
          <Sub style={{ marginBottom: 10 }}>
            {avgStepActive7(data) !== null
              ? 'These are Apple’s Active Energy figures, shown for comparison. Your daily target uses resting burn + active calories worked out from your steps (see below).'
              : 'Your daily target needs at least 3 days of step data. Until then your activity level setting is used.'}
            {h.updatedAt ? `  Updated ${new Date(h.updatedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.` : ''}
          </Sub>
          <Row style={{ gap: 8 }}>
            <Button small kind="ghost" title="Refresh" onPress={() => refresh().catch(() => {})} />
            <Button
              small
              kind="ghost"
              title="Disconnect"
              onPress={() => update((d) => ({ ...d, health: { connected: false, avgActive7: null, todayActive: null, updatedAt: null, steps: {}, active: {}, resting: {}, sleep: {} } }))}
            />
          </Row>
        </>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, borderRadius: 12, padding: 10 }}>
      <Text style={{ fontSize: 22, fontWeight: '800', color: C.text }}>
        {value}
        <Text style={{ fontSize: 13, fontWeight: '500', color: C.sub }}> cal</Text>
      </Text>
      <Sub>{label}</Sub>
    </View>
  );
}
