import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { fmtHM } from '../calc';
import { applyHealthReading, readActiveEnergy } from '../health';
import { overdue } from '../locks';
import { goToTab } from '../nav';
import { useStore } from '../store';
import { Button, C, Row } from './ui';
import { useNoSportsThisWeek, useRefreshSports } from './SportsCalendarCard';

/** Red banner at the top of Today: why the phone is locked right now and what unlocks it. */
export function LockBanner() {
  const { data, update } = useStore();
  const [checking, setChecking] = useState(false);
  const refreshSports = useRefreshSports();
  const noSports = useNoSportsThisWeek();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!data.locks.enabled) return null;
  const due = overdue(data, now);
  if (!due.length) return null;
  return (
    <View style={{ backgroundColor: C.danger, borderRadius: 14, padding: 14, marginBottom: 12 }}>
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }}>🔒 Your phone is locked</Text>
      {due.map((c) => (
        <View key={c.id} style={{ marginTop: 8 }}>
          <Pressable
            onPress={() => goToTab(c.open)}
            disabled={c.open === 'today' || !!c.end}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, backgroundColor: c.open === 'today' || c.end ? undefined : 'rgba(255,255,255,0.12)', borderRadius: 10, padding: c.open === 'today' || c.end ? 0 : 8 })}
          >
            <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
              {c.emoji} {c.label} · {c.end ? `${fmtHM(c.hm)}–${fmtHM(c.end)}` : `since ${fmtHM(c.hm)}`}
            </Text>
            <Text style={{ color: '#FEE2E2', fontSize: 14, marginTop: 2 }}>{c.shieldBody}</Text>
            {c.open === 'today' || c.end ? null : (
              <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700', marginTop: 4 }}>Tap to go there ›</Text>
            )}
          </Pressable>
          {c.id === 'walk' ? (
            checking ? (
              <ActivityIndicator color="#fff" style={{ marginTop: 8, alignSelf: 'flex-start' }} />
            ) : (
              <Button
                small
                kind="ghost"
                title="🔄 Check my steps"
                style={{ marginTop: 8, alignSelf: 'flex-start' }}
                onPress={async () => {
                  setChecking(true);
                  const r = await readActiveEnergy().catch(() => null);
                  if (r) update((d) => applyHealthReading(d, r));
                  setChecking(false);
                }}
              />
            )
          ) : null}
          {c.id === 'sportsweek' && data.sports.calendarId ? (
            <Row style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <Button small kind="ghost" title="🔄 Check my calendar" onPress={() => refreshSports()} />
              <Button small kind="ghost" title="No sports this week" onPress={noSports.toggle} />
            </Row>
          ) : null}
        </View>
      ))}
      {due.length > 1 && !due.every((c) => c.end) ? (
        <Text style={{ color: '#FEE2E2', fontSize: 13, marginTop: 8 }}>Everything unlocks once all of these are done.</Text>
      ) : null}
    </View>
  );
}
