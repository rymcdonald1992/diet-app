import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ABS_VIDEOS, absDay, absDue, absVideo, FOUNDATIONAL, KIND_LABEL, PHASE_NAME, TRIGGER_NOTES, TRIGGER_OPTIONS } from '../abs';
import { addDays, fmtHM, prettyDate, today, uid, WEEKDAYS, weekdayOf } from '../calc';
import { Button, C, Card, Check, H, Row, s, Segmented, Stepper, Sub } from '../components/ui';
import { playVideo } from '../components/VideoPlayer';
import { useStore } from '../store';
import { AbsKind, AbsSession, AppData } from '../types';

const phaseLine = (phase: 1 | 2, week: number, phaseWeek: number) => `${PHASE_NAME[phase]} · Week ${phaseWeek} of 3 (week ${week} of 6)`;
const dayLabel = prettyDate; // e.g. "Wed, Dec 30", or Today / Tomorrow

/** Abs: the No BS 6-Pack Formula. Today's session, logging, history and the start date. */
export function AbsScreen() {
  const { data } = useStore();
  const date = today();
  const day = absDay(data, date);
  const due = absDue(data, date);
  const start = data.locks.absStart ?? '';
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginBottom: 4 }}>🔥 Abs</Text>
      <Sub style={{ marginBottom: 12 }}>No BS 6-Pack Formula: 2 foundational workouts and 4 trigger sessions a week.</Sub>
      <Card>
        {day.started ? (
          <>
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.text }}>{phaseLine(day.phase, day.week, day.phaseWeek)}</Text>
            {day.cycle > 1 ? <Sub>Time through the program: {day.cycle}</Sub> : null}
            <Sub style={{ marginTop: 4 }}>
              {due
                ? due.done
                  ? `Today: ${KIND_LABEL[due.kind]} ✓ done`
                  : `Today: ${KIND_LABEL[due.kind]}, ${data.locks.abs ? `locks at ${fmtHM(due.lockAt)}` : 'due today'}`
                : 'Today: rest day. Nothing due.'}
            </Sub>
          </>
        ) : (
          <>
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.text }}>Starts {dayLabel(start)}</Text>
            <Sub>Week 1 begins with Foundational Workout 1. Nothing is due until then.</Sub>
          </>
        )}
      </Card>
      {due && (due.kind === 'f1' || due.kind === 'f2') ? <FoundationalCard kind={due.kind} phase={day.phase} week={day.week} /> : null}
      {due && due.kind === 'trigger' ? <TriggerCard phase={day.phase} week={day.week} /> : null}
      <WeekCard />
      <HistoryCard />
      <StartCard />
      <VideosCard />
    </ScrollView>
  );
}

const atTime = (at: number) => {
  const t = new Date(at);
  return fmtHM(`${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`);
};

/** The green "done" strip at the top of a finished session, which stays on screen with what you did. */
function DoneBanner({ text }: { text: string }) {
  return (
    <View style={{ backgroundColor: C.primarySoft, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8 }}>
      <Text style={{ color: C.primary, fontWeight: '800', fontSize: 15 }}>{text}</Text>
    </View>
  );
}

/** Foundational workout: reps (or seconds) for every set, saved as you type; Done once every set is filled in. */
function FoundationalCard({ kind, phase, week }: { kind: 'f1' | 'f2'; phase: 1 | 2; week: number }) {
  const { data, update } = useStore();
  const date = today();
  const w = FOUNDATIONAL[phase][kind];
  const logged = (data.abs?.log ?? []).find((x) => x.date === date && x.kind === kind);
  const draft = data.abs?.draft?.date === date && data.abs.draft.kind === kind ? data.abs.draft.sets : {};
  const all = w.groups.flatMap((g) => g.exercises);
  const complete = all.every((e) => Array.from({ length: e.sets }, (_, i) => (draft[e.name]?.[i] ?? '').trim()).every((v) => /^\d+$/.test(v) && +v > 0));
  const setVal = (name: string, i: number, v: string) =>
    update((d) => {
      const cur = d.abs?.draft?.date === date && d.abs.draft.kind === kind ? d.abs.draft.sets : {};
      const row = [...(cur[name] ?? [])];
      row[i] = v.replace(/[^\d]/g, '');
      return { ...d, abs: { log: d.abs?.log ?? [], draft: { date, kind, sets: { ...cur, [name]: row } } } };
    });
  const finish = () =>
    update((d) => {
      const sets = d.abs?.draft?.sets ?? {};
      const s: AbsSession = { id: uid(), date, kind, phase, week, sets, at: Date.now() };
      return { ...d, abs: { log: [...(d.abs?.log ?? []), s], draft: undefined } };
    });
  // Edit puts the logged sets back to change a number; tap Done again to log it (until then today isn't done).
  const edit = () =>
    update((d) => {
      if (!logged) return d;
      return { ...d, abs: { log: (d.abs?.log ?? []).filter((x) => x.id !== logged.id), draft: { date, kind, sets: logged.sets ?? {} } } };
    });
  return (
    <Card style={logged ? { borderWidth: 2, borderColor: C.primary } : undefined}>
      {logged ? <DoneBanner text={`✅ Done · logged at ${atTime(logged.at)}`} /> : null}
      <H>{w.title}</H>
      {logged ? null : <Sub style={{ marginBottom: 6 }}>{w.notes}</Sub>}
      {w.groups.map((g, gi) => (
        <View key={gi} style={{ marginTop: 6 }}>
          {g.title ? <Text style={{ fontSize: 15, fontWeight: '800', color: C.primary, marginTop: 4 }}>{g.title}</Text> : null}
          {g.note ? <Sub>{g.note}</Sub> : null}
          {g.exercises.map((e) => (
            <View key={e.name} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>{e.name}</Text>
              {absVideo(e.name) ? (
                <Pressable onPress={() => playVideo(absVideo(e.name)!, e.name)} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
                  <Text style={{ color: C.primary, fontSize: 13, fontWeight: '700' }}>▶️ How-to video</Text>
                </Pressable>
              ) : null}
              <Sub>
                {e.unit === 'sec' ? `${e.sets} × ${e.target}` : `${e.sets} × ${e.target} reps`}
              </Sub>
              {logged ? (
                <Row style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  {Array.from({ length: e.sets }, (_, i) => (
                    <View key={i} style={{ backgroundColor: C.primarySoft, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 }}>
                      <Text style={{ color: C.text, fontWeight: '700', fontSize: 15 }}>
                        ✓ {logged.sets?.[e.name]?.[i] || '–'} {e.unit === 'sec' ? 'sec' : 'reps'}
                      </Text>
                    </View>
                  ))}
                </Row>
              ) : (
              <Row style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                {Array.from({ length: e.sets }, (_, i) => (
                  <View key={i} style={[s.inputWrap, { width: 96 }]}>
                    <TextInput
                      value={draft[e.name]?.[i] ?? ''}
                      onChangeText={(v) => setVal(e.name, i, v)}
                      placeholder={e.unit === 'sec' ? `Set ${i + 1} sec` : `Set ${i + 1} reps`}
                      placeholderTextColor={C.sub}
                      keyboardType="number-pad"
                      style={[s.input, { fontSize: 15 }]}
                    />
                  </View>
                ))}
              </Row>
              )}
            </View>
          ))}
        </View>
      ))}
      {logged ? (
        <Button small kind="ghost" title="✏️ Edit" onPress={edit} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
      ) : (
        <>
          <Button title="✅ Done" onPress={finish} disabled={!complete} style={{ marginTop: 10 }} />
          {!complete ? <Sub style={{ marginTop: 4, textAlign: 'center' }}>Fill in every set to finish.</Sub> : null}
        </>
      )}
    </Card>
  );
}

/** Trigger session: tick the 3 you did, pick rounds, one tap. A second session is optional. */
function TriggerCard({ phase, week }: { phase: 1 | 2; week: number }) {
  const { data, update } = useStore();
  const date = today();
  const done = (data.abs?.log ?? []).filter((x) => x.date === date && x.kind === 'trigger');
  const [picked, setPicked] = useState<string[]>([]);
  const [rounds, setRounds] = useState(1);
  const [again, setAgain] = useState(false);
  const toggle = (n: string) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length >= 3 ? p : [...p, n]));
  const log = () => {
    const s: AbsSession = { id: uid(), date, kind: 'trigger', phase, week, exercises: picked, rounds, at: Date.now() };
    update((d) => ({ ...d, abs: { ...(d.abs ?? { log: [] }), log: [...(d.abs?.log ?? []), s] } }));
    setPicked([]);
    setRounds(1);
    setAgain(false);
  };
  const showForm = done.length === 0 || (again && done.length < 2);
  return (
    <Card style={done.length ? { borderWidth: 2, borderColor: C.primary } : undefined}>
      {done.length ? <DoneBanner text={`✅ Done${done.length > 1 ? ' ×2' : ''} · ${done.map((x) => `${x.rounds} round${x.rounds === 1 ? '' : 's'} at ${atTime(x.at)}`).join(', ')}`} /> : null}
      <H>Trigger session</H>
      {showForm ? (
        <>
          <Sub style={{ marginBottom: 6 }}>{done.length ? 'Optional second session.' : TRIGGER_NOTES}</Sub>
          {TRIGGER_OPTIONS.map((o) => {
            const on = picked.includes(o.name);
            return (
              <Pressable key={o.name} onPress={() => toggle(o.name)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, opacity: !on && picked.length >= 3 ? 0.45 : 1 }}>
                <Check on={on} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: C.text, fontWeight: '600' }}>{o.name}</Text>
                  <Sub>{o.target}</Sub>
                  {absVideo(o.name) ? (
                    <Pressable onPress={() => playVideo(absVideo(o.name)!, o.name)} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
                      <Text style={{ color: C.primary, fontSize: 13, fontWeight: '700' }}>▶️ How-to video</Text>
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          <Text style={{ fontSize: 14, color: C.text, fontWeight: '600', marginTop: 6, marginBottom: 4 }}>Rounds</Text>
          <Segmented options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))} value={rounds} onChange={setRounds} />
          <Button title={picked.length === 3 ? '✅ Done' : `Tick 3 exercises (${picked.length}/3)`} onPress={log} disabled={picked.length !== 3} style={{ marginTop: 10 }} />
          {again ? <Button kind="ghost" small title="Never mind" onPress={() => setAgain(false)} style={{ marginTop: 6 }} /> : null}
        </>
      ) : (
        <>
          {done.map((x, n) => (
            <View key={x.id} style={{ marginTop: n ? 14 : 0 }}>
              <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: C.text }}>{done.length > 1 ? `Session ${n + 1}` : 'What you did'}</Text>
                <View style={{ backgroundColor: C.primary, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 14 }}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>
                    🔁 {x.rounds} round{x.rounds === 1 ? '' : 's'}
                  </Text>
                </View>
              </Row>
              {TRIGGER_OPTIONS.map((o) => {
                const on = (x.exercises ?? []).includes(o.name);
                return (
                  <View key={o.name} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, opacity: on ? 1 : 0.35 }}>
                    <Check on={on} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, color: C.text, fontWeight: '600' }}>{o.name}</Text>
                      <Sub>{o.target}</Sub>
                    </View>
                  </View>
                );
              })}
            </View>
          ))}
          {done.length < 2 ? <Button kind="ghost" title="＋ Second session (optional)" onPress={() => setAgain(true)} style={{ marginTop: 8 }} /> : null}
        </>
      )}
    </Card>
  );
}

/** This week at a glance, Wednesday to Tuesday. */
function WeekCard() {
  const { data } = useStore();
  const date = today();
  let wed = date;
  while (weekdayOf(wed) !== 3) wed = addDays(wed, -1);
  const days = Array.from({ length: 7 }, (_, i) => addDays(wed, i));
  return (
    <Card>
      <H>📅 This week</H>
      {days.map((d) => {
        const k = absDay(data, d);
        const due = absDue(data, d);
        const label = !k.started ? 'Not started' : k.kind === 'rest' ? 'Rest' : KIND_LABEL[k.kind as AbsKind];
        const mark = due ? (due.done ? '✅' : d < date ? '❌' : d === date ? '👉' : '·') : '·';
        return (
          <Row key={d} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
            <Text style={{ color: C.text, fontWeight: d === date ? '800' : '500', fontSize: 14 }}>
              {mark} {WEEKDAYS[weekdayOf(d)]}
            </Text>
            <Sub>
              {label}
              {due && !due.done && d >= date ? ` · ${fmtHM(due.lockAt)}` : ''}
            </Sub>
          </Row>
        );
      })}
    </Card>
  );
}

const summary = (x: AbsSession) =>
  x.kind === 'trigger'
    ? `${(x.exercises ?? []).join(', ')} · ${x.rounds} round${x.rounds === 1 ? '' : 's'}`
    : Object.entries(x.sets ?? {})
        .map(([n, v]) => `${n}: ${v.filter(Boolean).join(', ')}`)
        .join('\n');

/** Every completed session, newest first. */
function HistoryCard() {
  const { data, update } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const log = [...(data.abs?.log ?? [])].sort((a, b) => b.at - a.at);
  if (!log.length) return null;
  const remove = (x: AbsSession) =>
    Alert.alert('Delete this session?', `${KIND_LABEL[x.kind]} on ${dayLabel(x.date)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => update((d: AppData) => ({ ...d, abs: { ...(d.abs ?? { log: [] }), log: (d.abs?.log ?? []).filter((y) => y.id !== x.id) } })) },
    ]);
  return (
    <Card>
      <H>📈 History</H>
      {log.map((x, i) => (
        <Pressable key={x.id} onPress={() => setOpen(open === x.id ? null : x.id)} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, flex: 1 }}>
              {KIND_LABEL[x.kind]}
              {x.kind === 'trigger' ? <Text style={{ color: C.primary, fontWeight: '800' }}>{`  🔁 ${x.rounds} round${x.rounds === 1 ? '' : 's'}`}</Text> : null}
            </Text>
            <Sub>{dayLabel(x.date)}</Sub>
          </Row>
          <Sub>
            {PHASE_NAME[x.phase]} · week {x.week} of 6
          </Sub>
          {open === x.id ? (
            <>
              <Sub style={{ marginTop: 4, color: C.text }}>{summary(x)}</Sub>
              <Button kind="ghost" small title="Delete" onPress={() => remove(x)} style={{ marginTop: 6, alignSelf: 'flex-start' }} />
            </>
          ) : null}
        </Pressable>
      ))}
    </Card>
  );
}

/** Week 1's start date. Moving it later waits until tomorrow while Phone locks are on (like other lock settings). */
function StartCard() {
  const { data, update } = useStore();
  const start = data.locks.absStart ?? '';
  const set = (d: string) => update((x) => ({ ...x, locks: { ...x.locks, absStart: d } }));
  return (
    <Card>
      <H>⚙️ Program start</H>
      <Sub style={{ marginBottom: 6 }}>Week 1 starts on this day. Phases and weeks count from here.</Sub>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: C.text, fontSize: 14 }}>Week 1 starts</Text>
        <Stepper label={start ? dayLabel(start) : '—'} onMinus={() => set(addDays(start || today(), -1))} onPlus={() => set(addDays(start || today(), 1))} />
      </Row>
      {start && weekdayOf(start) !== 3 ? <Sub style={{ marginTop: 4 }}>Tip: the plan has each week start on a Wednesday.</Sub> : null}
      {data.lockPending?.locks?.absStart ? <Sub style={{ marginTop: 4 }}>A later start ({dayLabel(data.lockPending.locks.absStart)}) applies tomorrow.</Sub> : null}
    </Card>
  );
}

/** How-to videos for the program's exercises. They play inside the app, so they work while a lock is on. */
function VideosCard() {
  return (
    <Card>
      <H>📚 How-to videos</H>
      <Sub style={{ marginBottom: 4 }}>Plays right here in My Diet, even while a phone lock is on.</Sub>
      {ABS_VIDEOS.map((v, i) => (
        <Pressable
          key={v.url}
          onPress={() => playVideo(v.url, v.name)}
          style={({ pressed }) => ({ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.6 : 1 })}
        >
          <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>{v.name}</Text>
          <Text style={{ color: C.primary, fontSize: 13, fontWeight: '700', marginTop: 2 }}>▶️ Watch video</Text>
        </Pressable>
      ))}
    </Card>
  );
}
