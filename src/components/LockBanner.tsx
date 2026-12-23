import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { fmtHM } from '../calc';
import { overdue } from '../locks';
import { useStore } from '../store';
import { C } from './ui';

/** Red banner at the top of Today: why the phone is locked right now and what unlocks it. */
export function LockBanner() {
  const { data } = useStore();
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
          <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
            {c.emoji} {c.label} · {c.end ? `${fmtHM(c.hm)}–${fmtHM(c.end)}` : `since ${fmtHM(c.hm)}`}
          </Text>
          <Text style={{ color: '#FEE2E2', fontSize: 14, marginTop: 2 }}>{c.shieldBody}</Text>
        </View>
      ))}
      {due.length > 1 && !due.every((c) => c.end) ? (
        <Text style={{ color: '#FEE2E2', fontSize: 13, marginTop: 8 }}>Everything unlocks once all of these are done.</Text>
      ) : null}
    </View>
  );
}
