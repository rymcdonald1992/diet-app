import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from 'react-native';
import { playVideo } from './VideoPlayer';
import { ClipView } from './ClipView';
import { fifteenVideo } from '../fifteenVideos';
import { pickPhotos, pickProgramFiles, ProgramFile, scanProgram, ScanError } from '../ai';
import { prettyDate, today, weightUnit } from '../calc';
import { allExercises, dayKey, exName, lastTime, mergeDays, plannedSets, programStatus, skippedToday, skipsInWeek, SKIPS_PER_WEEK, Slot, slotView, targetReps, toSlot } from '../program';
import { useStore } from '../store';
import { AppData, ProgramDay, ProgramLog, ProgramSet } from '../types';
import { Bar, Button, C, Card, H, Row, s, Sub } from './ui';

/** Your workout program: today's session, what you did last time, and progress through the weeks. */
export function ProgramCard({ slot = 'fifteen' }: { slot?: Slot }) {
  const { data: all, update: updateAll } = useStore();
  // Each program (15, Forearms) reads and writes its own log, drafts and swaps.
  const data = slotView(all, slot);
  const update = (fn: (x: AppData) => AppData) => updateAll((d) => toSlot(d, fn(slotView(d, slot)), slot));
  const [busy, setBusy] = useState(false);
  const [peek, setPeek] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [swapping, setSwapping] = useState<number | null>(null);
  const [clip, setClip] = useState<number | null>(null);
  const [newEx, setNewEx] = useState('');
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

  const { program, today: shown, next, doneToday: doneShown, done, total, weeks, finished } = st;
  // Doing two in one day: after finishing one, "Do it today too" opens the next session right away.
  const extra = data.programDouble === date && doneShown && !!next;
  const day = extra ? next : shown;
  const doneToday = extra ? false : doneShown;
  // Do another exercise from the program in this slot today (e.g. no dip bar at home). Same sets and reps.
  const swap = (i: number, to: string | null) => {
    if (!day) return;
    const k = dayKey(day);
    update((x) => {
      const cur = { ...(x.programSwaps?.[k] ?? {}) };
      if (to) cur[i] = to;
      else delete cur[i];
      return { ...x, programSwaps: { ...(x.programSwaps ?? {}), [k]: cur } };
    });
    setSwapping(null);
  };
  const setDouble = (on: boolean) => update((x) => ({ ...x, programDouble: on ? date : undefined }));
  const key = day ? dayKey(day) : '';
  // Every set is saved on the phone as you type it, so leaving the tab or closing the app loses nothing.
  const sets = data.programDraft?.[key] ?? (day ? startingSets(day, data.programLog[key]) : []);
  const change = (next: ProgramSet[][]) => update((x) => ({ ...x, programDraft: { ...(x.programDraft ?? {}), [key]: next } }));
  const setField = (i: number, k: number, f: 'w' | 'r', v: string) =>
    change(sets.map((ex, j) => (j !== i ? ex : ex.map((x, m) => (m === k ? { ...x, [f]: v } : x)))));
  const addSet = (i: number) =>
    // A new set starts with the weight of the one before it (most sets repeat the weight).
    change(sets.map((ex, j) => (j !== i ? ex : [...ex, { w: ex[ex.length - 1]?.w ?? '', r: '' }])));
  // Never fewer sets than the program asks for: every one of them has to be filled in.
  const minSets = (i: number) => (day ? plannedSets(day.exercises[i]?.detail ?? '') : 1);
  const removeSet = (i: number) => change(sets.map((ex, j) => (j !== i || ex.length <= minSets(i) ? ex : ex.slice(0, -1))));
  // Done for today needs a number in every weight and reps box (0 is fine for bodyweight).
  const isNum = (v: string) => /^\d+(?:[.,]\d+)?$/.test(v.trim());
  const missing = sets.reduce((n, ex) => n + ex.reduce((m, x) => m + (isNum(x.w) ? 0 : 1) + (isNum(x.r) ? 0 : 1), 0), 0);
  const finish = () => {
    if (!day || missing) return;
    const clean = sets.map((ex) => ex.map((x) => ({ w: x.w.trim(), r: x.r.trim() })));
    update((x) => {
      const programDraft = { ...(x.programDraft ?? {}) };
      delete programDraft[key];
      return {
        ...x,
        programDraft,
        programDouble: undefined,
        programLog: { ...x.programLog, [key]: { date, sets: clean, weights: clean.map((ex) => ex[0]?.w ?? ''), reps: clean.map((ex) => ex[0]?.r ?? '') } },
      };
    });
  };
  // Skip to the next day (15 only, once a week Mon-Sun): today's session is passed over, not done, and the next one
  // becomes today's. The lock and grade still need that next one done. Undo brings the skipped one back.
  const skipUsed = skipsInWeek(data, date);
  const skipped = slot === 'fifteen' ? skippedToday(data, date) : null;
  const canSkip = slot === 'fifteen' && !!day && !doneToday && !extra && total - done > 1 && skipUsed < SKIPS_PER_WEEK;
  const skip = () => {
    if (!canSkip || !day) return;
    update((x) => {
      const programDraft = { ...(x.programDraft ?? {}) };
      delete programDraft[key];
      return { ...x, programDraft, programLog: { ...x.programLog, [key]: { date, weights: [], skipped: true } } };
    });
    setConfirmSkip(false);
  };
  const undoSkip = () =>
    update((x) => {
      if (!skipped) return x;
      const programLog = { ...x.programLog };
      delete programLog[dayKey(skipped)];
      return { ...x, programLog };
    });
  // Undo keeps what you typed (back as saved sets) so you can fix a number and tap Done again.
  const undo = () =>
    update((x) => {
      const programLog = { ...x.programLog };
      delete programLog[key];
      return { ...x, programLog, programDraft: { ...(x.programDraft ?? {}), [key]: sets } };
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
      {slot === 'fifteen' && data.programDropDay7 !== false && program.days.length > total ? (
        <Sub style={{ marginTop: 4 }}>Day 7 (abs & butt) is left out every week, since you do abs daily: Day 6 goes straight to next week’s Day 1.</Sub>
      ) : null}
      {finished ? (
        <Sub style={{ marginTop: 10 }}>🎉 Program finished: all {total} sessions done.</Sub>
      ) : day ? (
        <View style={{ marginTop: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>
            {doneToday ? '✅ ' : ''}
            {extra ? 'Bonus session today: ' : ''}Week {day.week} of {weeks} · Day {day.day}
            {day.title ? ` · ${day.title}` : ''}
          </Text>
          {program.notes ? <Sub style={{ marginTop: 2 }}>{program.notes}</Sub> : null}
          {day.exercises.map((e, i) => {
            const name = exName(data, day, i);
            const swapped = name !== e.name;
            const last = lastTime(data, name, day, unit);
            return (
              <View key={i} style={{ paddingVertical: 8, borderBottomWidth: i < day.exercises.length - 1 ? 1 : 0, borderBottomColor: C.line }}>
                <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: C.text }}>
                    {name}
                    {swapped ? <Text style={{ color: C.sub, fontWeight: '500' }}> (instead of {e.name})</Text> : null}
                  </Text>
                  {!doneToday ? (
                    <Pressable onPress={() => setSwapping(swapping === i ? null : i)} hitSlop={8}>
                      <Text style={{ color: C.primary, fontWeight: '700', fontSize: 13 }}>{swapping === i ? 'Close' : '⇄ Swap'}</Text>
                    </Pressable>
                  ) : null}
                </Row>
                <Sub>{e.detail}</Sub>
                {e.url && !swapped ? (
                  <Pressable onPress={() => playVideo(e.url!, e.name)} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
                    <Text style={{ color: C.primary, fontSize: 13, fontWeight: '700', marginTop: 2 }}>▶️ How-to video</Text>
                  </Pressable>
                ) : null}
                {slot === 'fifteen' && fifteenVideo(name) ? (
                  <>
                    <Pressable onPress={() => setClip(clip === i ? null : i)} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
                      <Text style={{ color: C.primary, fontSize: 13, fontWeight: '700', marginTop: 2 }}>{clip === i ? '⏹ Hide video' : '▶️ Video'}</Text>
                    </Pressable>
                    {clip === i ? <ClipView data={fifteenVideo(name)!.data} aspect={fifteenVideo(name)!.aspect} /> : null}
                  </>
                ) : null}
                {swapping === i ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {swapped ? (
                      <Pressable onPress={() => swap(i, null)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1.5, borderColor: C.primary }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: C.primary }}>↩ Back to {e.name}</Text>
                      </Pressable>
                    ) : null}
                    {allExercises(data)
                      .filter((n) => n.toLowerCase() !== name.toLowerCase() && n.toLowerCase() !== e.name.trim().toLowerCase())
                      .map((n) => (
                        <Pressable key={n} onPress={() => swap(i, n)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card }}>
                          <Text style={{ fontSize: 13, fontWeight: '600', color: C.text }}>{n}</Text>
                        </Pressable>
                      ))}
                    <View style={[s.inputWrap, { minWidth: 180, flexGrow: 1 }]}>
                      <TextInput
                        value={newEx}
                        onChangeText={setNewEx}
                        placeholder="+ Another exercise"
                        placeholderTextColor={C.sub}
                        style={s.input}
                        returnKeyType="done"
                        onSubmitEditing={() => {
                          const n = newEx.trim();
                          if (!n) return;
                          update((x) => ({ ...x, programExtras: [...(x.programExtras ?? []).filter((o) => o.toLowerCase() !== n.toLowerCase()), n] }));
                          setNewEx('');
                          swap(i, n);
                        }}
                      />
                    </View>
                  </View>
                ) : null}
                {last ? <Sub style={{ color: C.primary }}>Last time: {last}</Sub> : null}
                {(sets[i] ?? []).map((x, k) => (
                  <Row key={k} style={{ gap: 8, marginTop: 6 }}>
                    <Text style={{ width: 50, color: isNum(x.w) && isNum(x.r) ? C.primary : C.sub, fontSize: 13, fontWeight: '700' }}>
                      {isNum(x.w) && isNum(x.r) ? '✓ ' : ''}Set {k + 1}
                    </Text>
                    <View style={[s.inputWrap, { flex: 1 }]}>
                      <TextInput
                        value={x.w}
                        onChangeText={(v) => setField(i, k, 'w', v)}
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
                        value={x.r}
                        onChangeText={(v) => setField(i, k, 'r', v)}
                        editable={!doneToday}
                        placeholder={targetReps(e.detail) ? `Reps (${targetReps(e.detail)})` : 'Reps'}
                        placeholderTextColor={C.sub}
                        keyboardType="number-pad"
                        style={s.input}
                      />
                      <Text style={s.suffix}>reps</Text>
                    </View>
                  </Row>
                ))}
                {!doneToday ? (
                  <Row style={{ gap: 8, marginTop: 6 }}>
                    <Button small kind="ghost" title="+ Set" onPress={() => addSet(i)} />
                    {(sets[i]?.length ?? 0) > minSets(i) ? <Button small kind="ghost" title="− Set" onPress={() => removeSet(i)} /> : null}
                  </Row>
                ) : null}
              </View>
            );
          })}
          {doneToday ? (
            <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
              <Sub>Done {prettyDate(date)}. Next session tomorrow.</Sub>
              <Button small kind="ghost" title="Undo" onPress={undo} />
            </Row>
          ) : (
            <>
              <Button title="✅ Done for today" onPress={finish} disabled={missing > 0} style={{ marginTop: 10 }} />
              {missing ? (
                <Sub style={{ marginTop: 6, textAlign: 'center' }}>
                  Fill in a number for weight and reps on every set first ({missing} box{missing === 1 ? '' : 'es'} left). Use 0 for bodyweight.
                </Sub>
              ) : null}
              {skipped ? (
                <Row style={{ marginTop: 10, justifyContent: 'space-between' }}>
                  <Sub style={{ flex: 1 }}>
                    ⏭️ Skipped Week {skipped.week} · Day {skipped.day} today. This is the next one.
                  </Sub>
                  <Button small kind="ghost" title="Undo" onPress={undoSkip} />
                </Row>
              ) : slot === 'fifteen' && !extra && total - done > 1 ? (
                confirmSkip ? (
                  <View style={{ marginTop: 10, backgroundColor: C.bg, borderRadius: 12, padding: 12 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>Skip Week {day.week} · Day {day.day}?</Text>
                    <Sub style={{ marginTop: 2 }}>
                      The next session becomes today’s. You still need to do that one to clear the lock. You get one skip a week (Monday to Sunday).
                    </Sub>
                    <Row style={{ gap: 8, marginTop: 8 }}>
                      <Button small title="⏭️ Yes, skip it" onPress={skip} />
                      <Button small kind="ghost" title="Cancel" onPress={() => setConfirmSkip(false)} />
                    </Row>
                  </View>
                ) : (
                  <Button
                    small
                    kind="ghost"
                    title={canSkip ? '⏭️ Skip to the next day (1 a week)' : '⏭️ Skip used this week'}
                    disabled={!canSkip}
                    onPress={() => setConfirmSkip(true)}
                    style={{ marginTop: 10, alignSelf: 'flex-start' }}
                  />
                )
              ) : null}
            </>
          )}
          {doneToday && next ? (
            <View style={{ marginTop: 10, backgroundColor: C.bg, borderRadius: 12, padding: 12 }}>
              <Pressable onPress={() => setPeek(!peek)} hitSlop={8}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: C.text, flex: 1 }}>
                    👀 Tomorrow: Week {next.week} · Day {next.day}
                    {next.title ? ` · ${next.title}` : ''}
                  </Text>
                  <Text style={{ color: C.primary, fontWeight: '600' }}>{peek ? 'Hide' : 'Show'}</Text>
                </Row>
              </Pressable>
              {peek
                ? next.exercises.map((e, i) => {
                    const last = lastTime(data, e.name, next, unit);
                    return (
                      <View key={i} style={{ paddingTop: 8 }}>
                        <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>{e.name}</Text>
                        <Sub>{e.detail}</Sub>
                        {last ? <Sub style={{ color: C.primary }}>Last time: {last}</Sub> : null}
                      </View>
                    );
                  })
                : null}
              <Button small kind="ghost" title="💪 Do it today too" onPress={() => setDouble(true)} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
            </View>
          ) : null}
          {extra ? (
            <Button small kind="ghost" title="Not today: save it for tomorrow" onPress={() => setDouble(false)} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
          ) : null}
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
                { text: 'Start over', style: 'destructive', onPress: () => update((x) => ({ ...x, programLog: {}, programDraft: {}, program: x.program && { ...x.program, startedOn: date } })) },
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
                { text: 'Remove', style: 'destructive', onPress: () => update((x) => ({ ...x, program: undefined, programLog: {}, programDraft: {} })) },
              ])
            }
          />
        </Row>
      )}
    </Card>
  );
}

/** The set lines for a session: what was logged (older one-line logs become set 1), else as many empty sets as the program says. */
function startingSets(day: ProgramDay, log: ProgramLog | undefined): ProgramSet[][] {
  return day.exercises.map((e, i) => {
    const logged = log?.sets?.[i] ?? (log && (log.weights[i] || log.reps?.[i]) ? [{ w: log.weights[i] ?? '', r: log.reps?.[i] ?? '' }] : null);
    if (logged?.length) return logged;
    return Array.from({ length: plannedSets(e.detail) }, () => ({ w: '', r: '' }));
  });
}
