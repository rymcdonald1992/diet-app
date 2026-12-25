import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, TextInput, View } from 'react-native';
import { pickPhotos, pickProgramFiles, ProgramFile, scanProgram, ScanError } from '../ai';
import { prettyDate, today, weightUnit } from '../calc';
import { dayKey, lastTime, mergeDays, programStatus } from '../program';
import { useStore } from '../store';
import { Bar, Button, C, Card, H, Row, s, Sub } from './ui';

/** Your workout program: today's session, what you did last time, and progress through the weeks. */
export function ProgramCard() {
  const { data, update } = useStore();
  const [busy, setBusy] = useState(false);
  const [weights, setWeights] = useState<Record<string, string[]>>({});
  const [repsTyped, setRepsTyped] = useState<Record<string, string[]>>({});
  const unit = weightUnit(data.profile.units);
  const date = today();
  const st = programStatus(data, date);

  const importPages = async (adding: boolean, from: 'photos' | 'files' = 'photos') => {
    let images: (string | ProgramFile)[];
    try {
      images = from === 'files' ? await pickProgramFiles() : await pickPhotos(8);
    } catch (e) {
      Alert.alert(from === 'files' ? 'Couldn’t open that file' : 'Couldn’t open your photos', e instanceof Error ? e.message : String(e));
      return;
    }
    if (!images.length) return;
    setBusy(true);
    try {
      const p = await scanProgram(images);
      const days = p.days.map((d) => ({ week: d.week, day: d.day, title: d.title, exercises: d.exercises }));
      update((x) => ({
        ...x,
        program:
          adding && x.program
            ? { ...x.program, days: mergeDays(x.program.days, days) }
            : { name: p.name || 'My program', notes: p.notes, days: mergeDays([], days), startedOn: date },
        programLog: adding ? x.programLog : {},
      }));
      const weeks = [...new Set(days.map((d) => d.week))].sort((a, b) => a - b);
      Alert.alert(
        `Read ${days.length} session${days.length === 1 ? '' : 's'}`,
        `Weeks ${weeks[0]}${weeks.length > 1 ? `–${weeks[weeks.length - 1]}` : ''}. Missing any? Add them with “📄 Add a file” or “📸 Add screenshots”.`,
      );
    } catch (e) {
      Alert.alert('Couldn’t read the program', e instanceof ScanError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!st) {
    return (
      <Card>
        <H>🏋️ Workout program</H>
        <Sub style={{ marginBottom: 10 }}>
          Upload your program’s PDF (from Files or iCloud Drive), or pick screenshots of its pages (up to 8 at a time). The AI reads
          every session, and the app shows you today’s workout and what you lifted last time. Saved only on this phone.
        </Sub>
        {busy ? (
          <View style={{ alignItems: 'center', marginVertical: 10 }}>
            <ActivityIndicator />
            <Sub style={{ marginTop: 6 }}>Reading your program… (a long PDF can take a minute)</Sub>
          </View>
        ) : (
          <>
            <Button title="📄 Upload a file (PDF)" onPress={() => importPages(false, 'files')} />
            <Button kind="ghost" title="📸 Pick screenshots" onPress={() => importPages(false)} style={{ marginTop: 8 }} />
          </>
        )}
      </Card>
    );
  }

  const { program, today: day, doneToday, done, total, weeks, finished } = st;
  const key = day ? dayKey(day) : '';
  const typed = weights[key] ?? data.programLog[key]?.weights ?? [];
  const typedReps = repsTyped[key] ?? data.programLog[key]?.reps ?? [];
  const setW = (i: number, v: string) => setWeights((w) => ({ ...w, [key]: Object.assign([...typed], { [i]: v }) }));
  const setR = (i: number, v: string) => setRepsTyped((w) => ({ ...w, [key]: Object.assign([...typedReps], { [i]: v }) }));
  const finish = () => {
    if (!day) return;
    update((x) => ({ ...x, programLog: { ...x.programLog, [key]: { date, weights: typed, reps: typedReps } } }));
  };
  const undo = () =>
    update((x) => {
      const programLog = { ...x.programLog };
      delete programLog[key];
      return { ...x, programLog };
    });

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H>🏋️ {program.name}</H>
        <Text style={{ color: C.sub, fontSize: 13 }}>
          {done} / {total}
        </Text>
      </Row>
      <Bar value={done} max={total} color={C.primary} />
      {finished ? (
        <Sub style={{ marginTop: 10 }}>🎉 Program finished: all {total} sessions done.</Sub>
      ) : day ? (
        <View style={{ marginTop: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>
            {doneToday ? '✅ ' : ''}Week {day.week} of {weeks} · Day {day.day}
            {day.title ? ` · ${day.title}` : ''}
          </Text>
          {program.notes ? <Sub style={{ marginTop: 2 }}>{program.notes}</Sub> : null}
          {day.exercises.map((e, i) => {
            const last = lastTime(data, e.name, day, unit);
            return (
              <View key={i} style={{ paddingVertical: 8, borderBottomWidth: i < day.exercises.length - 1 ? 1 : 0, borderBottomColor: C.line }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>{e.name}</Text>
                <Sub>{e.detail}</Sub>
                {last ? <Sub style={{ color: C.primary }}>Last time: {last}</Sub> : null}
                <Row style={{ gap: 8, marginTop: 6 }}>
                  <View style={[s.inputWrap, { flex: 1 }]}>
                    <TextInput
                      value={typed[i] ?? ''}
                      onChangeText={(v) => setW(i, v)}
                      editable={!doneToday}
                      placeholder="Weight"
                      placeholderTextColor={C.sub}
                      keyboardType="decimal-pad"
                      style={s.input}
                    />
                    <Text style={s.suffix}>{unit}</Text>
                  </View>
                  <View style={[s.inputWrap, { flex: 1 }]}>
                    <TextInput
                      value={typedReps[i] ?? ''}
                      onChangeText={(v) => setR(i, v)}
                      editable={!doneToday}
                      placeholder="Reps"
                      placeholderTextColor={C.sub}
                      keyboardType="number-pad"
                      style={s.input}
                    />
                    <Text style={s.suffix}>reps</Text>
                  </View>
                </Row>
              </View>
            );
          })}
          {doneToday ? (
            <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
              <Sub>Done {prettyDate(date)}. Next session tomorrow.</Sub>
              <Button small kind="ghost" title="Undo" onPress={undo} />
            </Row>
          ) : (
            <Button title="✅ Done for today" onPress={finish} style={{ marginTop: 10 }} />
          )}
        </View>
      ) : null}
      {busy ? (
        <ActivityIndicator style={{ marginTop: 10 }} />
      ) : (
        <Row style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <Button small kind="ghost" title="📄 Add a file" onPress={() => importPages(true, 'files')} />
          <Button small kind="ghost" title="📸 Add screenshots" onPress={() => importPages(true)} />
          <Button
            small
            kind="ghost"
            title="Start over"
            onPress={() =>
              Alert.alert('Start the program over?', 'Your logged sessions are cleared. The program itself stays.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Start over', style: 'destructive', onPress: () => update((x) => ({ ...x, programLog: {}, program: x.program && { ...x.program, startedOn: date } })) },
              ])
            }
          />
          <Button
            small
            kind="ghost"
            title="Remove"
            onPress={() =>
              Alert.alert('Remove this program?', 'The program and your logged sessions are deleted.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => update((x) => ({ ...x, program: undefined, programLog: {} })) },
              ])
            }
          />
        </Row>
      )}
    </Card>
  );
}
