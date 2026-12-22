// Daily reps: proof from Strengthside screenshots. A morning screenshot of today's reps, then one showing them
// finished. The AI reads each screenshot (exercises, done vs goal); phone locks wait on these (see locks.ts).
import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';
import { imageHash, pickRecipePhoto, scanReps, ScanError } from '../ai';
import { addDays, fmtHM, prettyDate, today } from '../calc';
import { Button, C, Card, H, Row, Sub } from '../components/ui';
import { ProgramCard } from '../components/ProgramCard';
import { lockCheckpoints } from '../locks';
import { useStore } from '../store';
import { AppData, RepsRead } from '../types';

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function usedBefore(data: AppData, hash: string): boolean {
  return Object.values(data.reps ?? {}).some((d) => [d.morning, d.finished, d.lastCheck].some((r) => r?.hash === hash));
}

function Exercises({ read }: { read: RepsRead }) {
  if (!read.exercises.length) return <Sub>{read.summary}</Sub>;
  return (
    <View style={{ marginTop: 4 }}>
      {read.exercises.map((x, i) => {
        const ok = x.target > 0 ? x.done >= x.target : x.done > 0;
        return (
          <Row key={i} style={{ justifyContent: 'space-between', paddingVertical: 3 }}>
            <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>
              {ok ? '✅' : '⏳'} {x.name}
            </Text>
            <Text style={{ color: ok ? C.primary : C.sub, fontSize: 15, fontWeight: '600' }}>
              {x.target > 0 ? `${x.done} / ${x.target}` : x.done}
            </Text>
          </Row>
        );
      })}
    </View>
  );
}

export function RepsScreen() {
  const { data, update } = useStore();
  const [busy, setBusy] = useState(false);
  const t = today();
  const day = data.reps?.[t] ?? {};
  const l = data.locks;
  const checks = lockCheckpoints(data).filter((c) => c.id.startsWith('reps'));

  const add = async () => {
    let base64: string | null = null;
    try {
      base64 = await pickRecipePhoto('library');
    } catch (e) {
      Alert.alert('Couldn’t open your photos', e instanceof Error ? e.message : String(e));
      return;
    }
    if (!base64) return;
    const hash = imageHash(base64);
    if (usedBefore(data, hash)) {
      Alert.alert('Already used', 'That screenshot was already added. Take a new one of today’s reps.');
      return;
    }
    setBusy(true);
    try {
      const out = await scanReps(base64, t);
      if (out.shown_date && out.shown_date !== t) {
        Alert.alert('Wrong day', `That screenshot is for ${prettyDate(out.shown_date)}, not today. Take one of today’s reps.`);
        return;
      }
      const read: RepsRead = { at: new Date().toISOString(), exercises: out.exercises, allDone: out.all_done, summary: out.summary, hash };
      const firstOfDay = !day.morning && !day.finished;
      update((d) => {
        const cur = d.reps?.[t] ?? {};
        return {
          ...d,
          reps: {
            ...d.reps,
            [t]: { ...cur, lastCheck: read, ...(cur.morning ? {} : { morning: read }), ...(read.allDone ? { finished: read } : {}) },
          },
        };
      });
      if (read.allDone) Alert.alert('💪 Reps done!', `${read.summary}\n\nNice work. Everything’s unlocked for today.`);
      else if (firstOfDay) Alert.alert('📸 Got today’s reps', `${read.summary}\n\nYour morning lock is off. Come back with a screenshot once they’re finished.`);
      else Alert.alert('Not done yet', `${read.summary}\n\nFinish them in Strengthside, then add a new screenshot.`);
    } catch (e) {
      Alert.alert('Couldn’t check that screenshot', e instanceof ScanError || e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const history = Array.from({ length: 7 }, (_, i) => addDays(t, -(i + 1)));

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginBottom: 4 }}>💪 Daily reps</Text>
      <Sub style={{ marginBottom: 12 }}>Screenshot your reps in Strengthside and add them here. The AI reads what’s done.</Sub>

      <Card>
        <H>Today</H>
        <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
          <Text style={{ color: C.text, fontSize: 16, flex: 1 }}>{day.morning || day.finished ? '✅' : '⬜'} Morning screenshot</Text>
          <Sub>{day.morning ? timeOf(day.morning.at) : day.finished ? timeOf(day.finished.at) : `by ${fmtHM(data.reminders.weighStart)}`}</Sub>
        </Row>
        <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
          <Text style={{ color: C.text, fontSize: 16, flex: 1 }}>{day.finished ? '✅' : '⬜'} Reps finished</Text>
          <Sub>{day.finished ? timeOf(day.finished.at) : `by ${fmtHM(l.repsEveningTime)}`}</Sub>
        </Row>
        {(day.finished ?? day.lastCheck) && <Exercises read={(day.finished ?? day.lastCheck)!} />}
        {busy ? (
          <Row style={{ gap: 8, marginTop: 12 }}>
            <ActivityIndicator color={C.primary} />
            <Sub>Reading your screenshot…</Sub>
          </Row>
        ) : (
          !day.finished && (
            <Button
              title={day.morning ? '📸 Add a “done” screenshot' : '📸 Add today’s reps screenshot'}
              onPress={add}
              style={{ marginTop: 12 }}
            />
          )
        )}
      </Card>

      <ProgramCard />

      <Card>
        <H>🔒 Locks</H>
        {l.enabled && checks.length ? (
          <Sub>
            {checks.map((c) => `${c.done ? '✅' : '🔒'} ${c.label}: from ${fmtHM(c.hm)}`).join('\n')}
            {'\n'}Every app except your Always open ones (add My Diet and Strengthside) locks until it’s done.
          </Sub>
        ) : (
          <Sub>Off. Turn on 🔒 Phone locks and the 💪 reps locks on the Reminders tab.</Sub>
        )}
      </Card>

      <Card>
        <H>Last 7 days</H>
        {history.map((d) => {
          const r = data.reps?.[d];
          return (
            <Row key={d} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
              <Text style={{ color: C.text, fontSize: 15, width: 110 }}>{prettyDate(d)}</Text>
              <Text style={{ color: r?.finished ? C.primary : C.sub, fontSize: 14, flex: 1, textAlign: 'right' }} numberOfLines={2}>
                {r?.finished ? `✅ ${r.finished.summary}` : r?.lastCheck ? `⏳ ${r.lastCheck.summary}` : '—'}
              </Text>
            </Row>
          );
        })}
      </Card>
    </ScrollView>
  );
}
