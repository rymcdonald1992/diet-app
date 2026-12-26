import React, { useCallback, useEffect, useState } from 'react';
import { WakeCard } from '../components/WakeCard';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, C, Card, Field, H, Row, Segmented, Stepper, Sub } from '../components/ui';
import { addDays, fmtHM, fmtWater, hmToMin, prettyDate, shiftTime, today, uid, WEEKDAYS } from '../calc';
import { rxDays } from '../rx';
import {
  buildRequests,
  ensurePermission,
  MAX_SCHEDULED,
  permissionStatus,
  scheduleSummary,
  sendTest,
  slotsUsed,
  weighedOn,
  weighTimes,
} from '../reminders';
import { useStore } from '../store';
import PhoneLocksCard from '../components/PhoneLocksCard';
import { bedtimeFor, onTime } from '../bed';
import { waterGoalMl, waterServingMl } from '../water';
import { CustomReminder, Meal, MEAL_LABEL, MEALS, Reminders } from '../types';

const EMOJIS = ['🔔', '💧', '⚖️', '🍽️', '🥗', '💊', '🚶', '🏋️', '😴', '🛒', '📝', '☕', '📅'];
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

const TEMPLATES: Omit<CustomReminder, 'id' | 'enabled' | 'date'>[] = [
  { emoji: '💧', title: 'Drink water', body: 'Have a glass of water.', times: ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00'], repeat: 'weekly', days: EVERY_DAY },
  { emoji: '⚖️', title: 'Weigh in', body: 'Step on the scale before breakfast and log it.', times: ['07:00'], repeat: 'weekly', days: [2] },
  { emoji: '📝', title: 'Log your food', body: "Did you log everything you ate today?", times: ['20:30'], repeat: 'weekly', days: EVERY_DAY },
  { emoji: '💊', title: 'Vitamins', body: '', times: ['08:00'], repeat: 'weekly', days: EVERY_DAY },
  { emoji: '🚶', title: 'Go for a walk', body: '30 minutes counts!', times: ['17:30'], repeat: 'weekly', days: [2, 3, 4, 5, 6] },
  { emoji: '📅', title: 'Plan next week', body: 'Fill in next week\'s meals so your grocery list is ready.', times: ['19:00'], repeat: 'weekly', days: [1] },
];

function blank(): CustomReminder {
  return { id: '', emoji: '🔔', title: '', body: '', enabled: true, times: ['09:00'], repeat: 'weekly', days: EVERY_DAY, date: today() };
}

export function RemindersScreen() {
  const { data, update } = useStore();
  const r = data.reminders;
  const [editing, setEditing] = useState<CustomReminder | null>(null);
  const [perm, setPerm] = useState<'granted' | 'denied' | 'undetermined'>('granted');

  const refreshPerm = useCallback(() => {
    permissionStatus().then(setPerm).catch(() => {});
  }, []);
  useEffect(() => {
    refreshPerm();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refreshPerm());
    return () => sub.remove();
  }, [refreshPerm]);

  const total = buildRequests(data).length;
  const setReminders = (patch: Partial<Reminders>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...patch } }));
  const toggleCustom = (id: string, enabled: boolean) =>
    update((d) => ({ ...d, customReminders: d.customReminders.map((x) => (x.id === id ? { ...x, enabled } : x)) }));

  const askPermission = async () => {
    const ok = await ensurePermission();
    refreshPerm();
    if (!ok) Linking.openSettings();
  };

  const sorted = [...data.customReminders].sort((a, b) => hmToMin(a.times[0] ?? '00:00') - hmToMin(b.times[0] ?? '00:00'));

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginBottom: 12 }}>Reminders</Text>

      {perm !== 'granted' && (
        <Card style={{ backgroundColor: '#FEF2F2' }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: C.danger }}>Notifications are off</Text>
          <Sub style={{ marginVertical: 6 }}>
            {perm === 'denied'
              ? 'Turn on notifications for this app in iPhone Settings, or no reminders will come through.'
              : 'Allow notifications so your reminders can come through.'}
          </Sub>
          <Button small title={perm === 'denied' ? 'Open Settings' : 'Allow notifications'} onPress={askPermission} style={{ alignSelf: 'flex-start' }} />
        </Card>
      )}

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H>🔔 My reminders</H>
          <Button small title="+ New" onPress={() => setEditing(blank())} />
        </Row>
        {!sorted.length && <Sub style={{ marginBottom: 8 }}>Make a reminder for anything, at any time. Or start from an idea below.</Sub>}
        {sorted.map((c) => (
          <Pressable key={c.id} onPress={() => setEditing(c)}>
            <Row style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line, opacity: c.enabled ? 1 : 0.5 }}>
              <Text style={{ fontSize: 24, marginRight: 10 }}>{c.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: C.text }}>{c.title || 'Reminder'}</Text>
                <Sub>{scheduleSummary(c, fmtHM)}</Sub>
                {!!c.body && <Text numberOfLines={1} style={{ fontSize: 13, color: C.sub }}>“{c.body}”</Text>}
              </View>
              <Switch value={c.enabled} onValueChange={(v) => toggleCustom(c.id, v)} trackColor={{ true: C.primary }} />
            </Row>
          </Pressable>
        ))}
      </Card>

      <Card>
        <H>💡 Ideas — tap to add</H>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TEMPLATES.map((t) => (
            <Pressable
              key={t.title}
              onPress={() => setEditing({ ...t, id: '', enabled: true, date: today() })}
              style={{ backgroundColor: C.primarySoft, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20 }}
            >
              <Text style={{ color: C.primary, fontWeight: '600' }}>
                {t.emoji} {t.title}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <WakeCard />

      <BedtimeCard />

      <WeighNagCard />

      <WaterReminderCard />

      <PhoneLocksCard />

      <CreatineCard />
      <RxCard />
      <TodoReminderCard />

      <ReportReminderCard />

      <Card>
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>🍽️ Meal reminders</Text>
            <Sub>Lists what’s on your plan at each meal time</Sub>
          </View>
          <Switch value={r.meals} onValueChange={(v) => setReminders({ meals: v })} trackColor={{ true: C.primary }} />
        </Row>
        {r.meals &&
          MEALS.map((m: Meal) => (
            <Row key={m} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
              <Text style={{ color: C.text, fontSize: 15 }}>{MEAL_LABEL[m]}</Text>
              <Stepper
                label={fmtHM(r.times[m])}
                onMinus={() => setReminders({ times: { ...r.times, [m]: shiftTime(r.times[m], -15) } })}
                onPlus={() => setReminders({ times: { ...r.times, [m]: shiftTime(r.times[m], 15) } })}
              />
            </Row>
          ))}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>🛒 Grocery reminder</Text>
            <Sub>Daily nudge to check you have the foods for today and tomorrow</Sub>
          </View>
          <Switch value={r.shopping} onValueChange={(v) => setReminders({ shopping: v })} trackColor={{ true: C.primary }} />
        </Row>
        {r.shopping && (
          <>
            <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
              <Text style={{ color: C.text, fontSize: 15 }}>Today’s foods</Text>
              <Stepper
                label={fmtHM(r.shopTodayTime)}
                onMinus={() => setReminders({ shopTodayTime: shiftTime(r.shopTodayTime, -30) })}
                onPlus={() => setReminders({ shopTodayTime: shiftTime(r.shopTodayTime, 30) })}
              />
            </Row>
            <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
              <Text style={{ color: C.text, fontSize: 15 }}>Tomorrow’s foods</Text>
              <Stepper
                label={fmtHM(r.shopTomorrowTime)}
                onMinus={() => setReminders({ shopTomorrowTime: shiftTime(r.shopTomorrowTime, -30) })}
                onPlus={() => setReminders({ shopTomorrowTime: shiftTime(r.shopTomorrowTime, 30) })}
              />
            </Row>
            <Sub>Skipped on days with nothing planned.</Sub>
          </>
        )}
      </Card>

      <Sub style={{ textAlign: 'center', color: total > MAX_SCHEDULED ? C.danger : C.sub }}>
        {total > MAX_SCHEDULED
          ? `iPhone allows about ${MAX_SCHEDULED} scheduled alerts per app. You have ${total}, so the furthest-out meal reminders wait until closer to the day.`
          : `${total} alert${total === 1 ? '' : 's'} scheduled (iPhone limit ≈ ${MAX_SCHEDULED}).`}
      </Sub>

      <ReminderEditor
        reminder={editing}
        onClose={() => setEditing(null)}
        onSave={(c) => {
          update((d) =>
            c.id
              ? { ...d, customReminders: d.customReminders.map((x) => (x.id === c.id ? c : x)) }
              : { ...d, customReminders: [...d.customReminders, { ...c, id: uid() }] }
          );
          setEditing(null);
        }}
        onDelete={(id) => {
          update((d) => ({ ...d, customReminders: d.customReminders.filter((x) => x.id !== id) }));
          setEditing(null);
        }}
      />
    </ScrollView>
  );
}

function ReminderEditor(props: EditorProps) {
  return props.reminder ? <ReminderEditorSheet {...props} reminder={props.reminder} /> : null;
}

type EditorProps = {
  reminder: CustomReminder | null;
  onClose: () => void;
  onSave: (r: CustomReminder) => void;
  onDelete: (id: string) => void;
};

function ReminderEditorSheet({
  reminder,
  onClose,
  onSave,
  onDelete,
}: EditorProps & { reminder: CustomReminder }) {
  const [r, setR] = useState<CustomReminder>(reminder);
  const [newTime, setNewTime] = useState(
    reminder.times.length ? shiftTime([...reminder.times].sort().at(-1)!, 60) : '09:00'
  );
  const [every, setEvery] = useState(2);
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('21:00');
  const [showRepeat, setShowRepeat] = useState(false);

  const set = (patch: Partial<CustomReminder>) => setR((x) => ({ ...x, ...patch }));
  const addTime = (hm: string) => set({ times: [...new Set([...r.times, hm])].sort() });
  const fillEvery = () => {
    const out: string[] = [];
    for (let m = hmToMin(from); m <= hmToMin(to); m += every * 60) {
      out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
    }
    if (out.length) set({ times: out });
    setShowRepeat(false);
  };
  const toggleDay = (d: number) => set({ days: r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d].sort() });

  const slots = slotsUsed({ ...r, enabled: true });
  const canSave = r.title.trim() && r.times.length && (r.repeat === 'once' || r.days.length);

  return (
    <Modal visible={!!reminder} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.card }} edges={['bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Row style={{ justifyContent: 'space-between', padding: 16, paddingBottom: 8 }}>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16 }}>Cancel</Text>
            </Pressable>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{reminder?.id ? 'Edit reminder' : 'New reminder'}</Text>
            <Pressable onPress={() => canSave && onSave({ ...r, title: r.title.trim(), body: r.body.trim() })} hitSlop={12} disabled={!canSave}>
              <Text style={{ color: canSave ? C.primary : C.sub, fontSize: 16, fontWeight: '700' }}>Save</Text>
            </Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              {EMOJIS.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => set({ emoji: e })}
                  style={{ padding: 8, marginRight: 4, borderRadius: 10, backgroundColor: r.emoji === e ? C.primarySoft : 'transparent' }}
                >
                  <Text style={{ fontSize: 24 }}>{e}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Field label="Title" value={r.title} onChangeText={(v) => set({ title: v })} placeholder="e.g. Take my vitamins" />
            <Field label="Message (optional)" value={r.body} onChangeText={(v) => set({ body: v })} placeholder="Shown under the title" multiline />

            <Text style={{ fontSize: 13, color: C.sub, marginBottom: 6 }}>Repeat</Text>
            <Segmented
              options={[
                { value: 'weekly', label: 'Repeat' },
                { value: 'once', label: 'One time' },
              ]}
              value={r.repeat}
              onChange={(v) => set({ repeat: v })}
            />

            {r.repeat === 'weekly' ? (
              <>
                <Row style={{ gap: 6, marginTop: 12 }}>
                  {WEEKDAYS.map((w, i) => {
                    const d = i + 1;
                    const on = r.days.includes(d);
                    return (
                      <Pressable
                        key={w}
                        onPress={() => toggleDay(d)}
                        style={{ flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: on ? C.primary : C.bg }}
                      >
                        <Text style={{ color: on ? '#fff' : C.sub, fontWeight: '600' }}>{w.slice(0, 1)}</Text>
                      </Pressable>
                    );
                  })}
                </Row>
                <Row style={{ gap: 8, marginTop: 8 }}>
                  <Button small kind="ghost" title="Every day" onPress={() => set({ days: EVERY_DAY })} />
                  <Button small kind="ghost" title="Weekdays" onPress={() => set({ days: [2, 3, 4, 5, 6] })} />
                  <Button small kind="ghost" title="Weekends" onPress={() => set({ days: [1, 7] })} />
                </Row>
              </>
            ) : (
              <Row style={{ justifyContent: 'space-between', marginTop: 12 }}>
                <Text style={{ fontSize: 15, color: C.text }}>Date</Text>
                <Stepper
                  label={prettyDate(r.date)}
                  onMinus={() => r.date > today() && set({ date: addDays(r.date, -1) })}
                  onPlus={() => set({ date: addDays(r.date, 1) })}
                />
              </Row>
            )}

            <Text style={{ fontSize: 13, color: C.sub, marginTop: 16, marginBottom: 6 }}>Times</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {r.times.map((hm) => (
                <Pressable
                  key={hm}
                  onPress={() => set({ times: r.times.filter((x) => x !== hm) })}
                  style={{ backgroundColor: C.bg, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12 }}
                >
                  <Text style={{ color: C.text, fontWeight: '600' }}>{fmtHM(hm)}  ✕</Text>
                </Pressable>
              ))}
              {!r.times.length && <Sub>Add at least one time</Sub>}
            </View>
            <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
              <Stepper label={fmtHM(newTime)} onMinus={() => setNewTime(shiftTime(newTime, -15))} onPlus={() => setNewTime(shiftTime(newTime, 15))} />
              <Button small title="Add time" onPress={() => addTime(newTime)} />
            </Row>

            <Pressable onPress={() => setShowRepeat(!showRepeat)} style={{ marginTop: 12 }}>
              <Text style={{ color: C.primary, fontWeight: '600' }}>{showRepeat ? '▾' : '▸'} Repeat every few hours</Text>
            </Pressable>
            {showRepeat && (
              <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 12, marginTop: 8 }}>
                <Segmented options={[1, 2, 3, 4].map((h) => ({ value: h, label: `Every ${h}h` }))} value={every} onChange={setEvery} />
                <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
                  <Text style={{ color: C.text }}>From</Text>
                  <Stepper label={fmtHM(from)} onMinus={() => setFrom(shiftTime(from, -30))} onPlus={() => setFrom(shiftTime(from, 30))} />
                </Row>
                <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
                  <Text style={{ color: C.text }}>Until</Text>
                  <Stepper label={fmtHM(to)} onMinus={() => setTo(shiftTime(to, -30))} onPlus={() => setTo(shiftTime(to, 30))} />
                </Row>
                <Button small title="Use these times" onPress={fillEvery} style={{ marginTop: 10 }} />
              </View>
            )}

            <Sub style={{ marginTop: 14 }}>
              {canSave ? scheduleSummary(r, fmtHM) : 'Give it a title, a time and at least one day.'}
              {slots > 14 ? `  ·  Uses ${slots} of the ~${MAX_SCHEDULED} alerts iPhone allows — pick "Every day" to use fewer.` : ''}
            </Sub>

            <Button
              kind="ghost"
              title="Send me a test now"
              style={{ marginTop: 16 }}
              onPress={async () => {
                const ok = await sendTest(r);
                Alert.alert(ok ? 'Test on its way' : 'Notifications are off', ok ? 'It arrives in about 5 seconds. Lock your phone or switch apps to see it as a banner.' : 'Turn on notifications for this app in iPhone Settings.');
              }}
            />
            {reminder?.id ? (
              <Button
                kind="danger"
                title="Delete reminder"
                style={{ marginTop: 8 }}
                onPress={() =>
                  Alert.alert('Delete reminder?', r.title, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => onDelete(r.id) },
                  ])
                }
              />
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function WeighNagCard() {
  const { data, update } = useStore();
  const r = data.reminders;
  const set = (p: Partial<typeof r>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...p } }));
  const count = weighTimes(r).length;
  const done = weighedOn(data, today());
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>⚖️ Weigh-in reminder</Text>
          <Sub>Keeps reminding you until you log today’s weight</Sub>
        </View>
        <Switch value={r.weighNag} onValueChange={(v) => set({ weighNag: v })} trackColor={{ true: C.primary }} />
      </Row>
      {r.weighNag && (
        <>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>From</Text>
            <Stepper
              label={fmtHM(r.weighStart)}
              onMinus={() => set({ weighStart: shiftTime(r.weighStart, -30) })}
              onPlus={() => hmToMin(r.weighStart) + 30 <= hmToMin(r.weighEnd) && set({ weighStart: shiftTime(r.weighStart, 30) })}
            />
          </Row>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>Until</Text>
            <Stepper
              label={fmtHM(r.weighEnd)}
              onMinus={() => hmToMin(r.weighEnd) - 30 >= hmToMin(r.weighStart) && set({ weighEnd: shiftTime(r.weighEnd, -30) })}
              onPlus={() => set({ weighEnd: shiftTime(r.weighEnd, 30) })}
            />
          </Row>
          <Text style={{ color: C.text, fontSize: 15, marginTop: 4, marginBottom: 6 }}>Every</Text>
          <Segmented
            options={[5, 10, 15, 30].map((m) => ({ value: m, label: `${m} min` }))}
            value={r.weighEvery}
            onChange={(v) => set({ weighEvery: v })}
          />
          <Sub style={{ marginTop: 8 }}>
            {done ? '✅ Weighed in today. No more reminders until tomorrow. ' : ''}
            Up to {count} reminders a morning. Tap one to go straight to the weigh-in. Log your weight on the Report card tab and they stop.
          </Sub>
        </>
      )}
    </Card>
  );
}

function WaterReminderCard() {
  const { data, update } = useStore();
  const r = data.reminders;
  const set = (p: Partial<typeof r>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...p } }));
  const times = [...r.waterTimes].sort();
  const setTime = (n: number, hm: string) => set({ waterTimes: times.map((x, i) => (i === n ? hm : x)) });
  const u = data.profile.units;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>💧 Water reminders</Text>
          <Sub>
            {fmtWater(waterGoalMl(data), u)} a day in {times.length} reminders of about {fmtWater(waterServingMl(data), u)}. Once you hit the goal,
            the rest stop for the day.
          </Sub>
        </View>
        <Switch value={r.water} onValueChange={(v) => set({ water: v })} trackColor={{ true: C.primary }} />
      </Row>
      {r.water &&
        times.map((hm, n) => (
          <Row key={n} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>
              {n + 1} of {times.length}
            </Text>
            <Stepper label={fmtHM(hm)} onMinus={() => setTime(n, shiftTime(hm, -30))} onPlus={() => setTime(n, shiftTime(hm, 30))} />
          </Row>
        ))}
      {r.water && (
        <>
          <Text style={{ color: C.text, fontSize: 15, marginTop: 8, marginBottom: 6 }}>Keep nudging every {r.waterFollowEvery} min until logged</Text>
          <Segmented
            options={[0, 1, 2, 3, 4].map((k) => ({ value: k, label: k === 0 ? 'Off' : `${k * r.waterFollowEvery}m` }))}
            value={r.waterFollowUps}
            onChange={(v) => set({ waterFollowUps: v })}
          />
          <Sub style={{ marginTop: 6 }}>
            {r.waterFollowUps
              ? `Each reminder repeats up to ${r.waterFollowUps} more times (${times.length * (r.waterFollowUps + 1)} water alerts a day at most). Reminder 3 stops once you've logged 3 portions, and so on.`
              : 'One alert per reminder.'}
          </Sub>
        </>
      )}
    </Card>
  );
}

function CreatineCard() {
  const { data, update } = useStore();
  const r = data.reminders;
  const set = (p: Partial<typeof r>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...p } }));
  const times = [...r.creatineTimes].sort();
  const setTime = (n: number, hm: string) => set({ creatineTimes: times.map((x, i) => (i === n ? hm : x)) });
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>💊 Creatine</Text>
          <Sub>5 g by each time below. It’s on Today’s checklist, with a reminder 30 min before (tap ✅ Did it).</Sub>
        </View>
        <Switch value={r.creatine} onValueChange={(v) => set({ creatine: v })} trackColor={{ true: C.primary }} />
      </Row>
      {r.creatine &&
        times.map((hm, n) => (
          <Row key={n} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>
              Dose {n + 1} by
            </Text>
            <Stepper label={fmtHM(hm)} onMinus={() => setTime(n, shiftTime(hm, -30))} onPlus={() => setTime(n, shiftTime(hm, 30))} />
          </Row>
        ))}
    </Card>
  );
}

function RxCard() {
  const { data, update } = useStore();
  const r = data.reminders;
  const set = (p: Partial<typeof r>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...p } }));
  const next = rxDays(data, today(), 4);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>💊 Prescription</Text>
          <Sub>Every other weekday (weekends don’t count). On Today’s checklist, with reminders at 15 min before and on time.</Sub>
        </View>
        <Switch value={r.rx} onValueChange={(v) => set({ rx: v })} trackColor={{ true: C.primary }} />
      </Row>
      {r.rx && (
        <>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>Take it by</Text>
            <Stepper label={fmtHM(r.rxTime)} onMinus={() => set({ rxTime: shiftTime(r.rxTime, -15) })} onPlus={() => set({ rxTime: shiftTime(r.rxTime, 15) })} />
          </Row>
          <Sub>Next: {next.map((d) => prettyDate(d)).join(' · ') || '—'}</Sub>
        </>
      )}
    </Card>
  );
}

function TodoReminderCard() {
  const { data, update } = useStore();
  const r = data.reminders;
  const set = (p: Partial<typeof r>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...p } }));
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>📝 Tomorrow’s to-do list</Text>
          <Sub>Write it on the Today tab and email it to yourself. Graded on your report card. Up to 6 reminders, every 15 min from 75 min before it’s due, until it’s sent.</Sub>
        </View>
        <Switch value={r.todo} onValueChange={(v) => set({ todo: v })} trackColor={{ true: C.primary }} />
      </Row>
      {r.todo && (
        <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>Email it by</Text>
          <Stepper label={fmtHM(r.todoBy)} onMinus={() => set({ todoBy: shiftTime(r.todoBy, -30) })} onPlus={() => set({ todoBy: shiftTime(r.todoBy, 30) })} />
        </Row>
      )}
    </Card>
  );
}

function ReportReminderCard() {
  const { data, update } = useStore();
  const r = data.reminders;
  const set = (p: Partial<typeof r>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...p } }));
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>📋 Report card</Text>
          <Sub>An evening alert to check how you did today</Sub>
        </View>
        <Switch value={r.report} onValueChange={(v) => set({ report: v })} trackColor={{ true: C.primary }} />
      </Row>
      {r.report && (
        <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>Every day at</Text>
          <Stepper label={fmtHM(r.reportTime)} onMinus={() => set({ reportTime: shiftTime(r.reportTime, -30) })} onPlus={() => set({ reportTime: shiftTime(r.reportTime, 30) })} />
        </Row>
      )}
    </Card>
  );
}

function BedtimeCard() {
  const { data, update } = useStore();
  const r = data.reminders;
  const set = (p: Partial<typeof r>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...p } }));
  const last = Array.from({ length: 7 }, (_, i) => addDays(today(), -1 - i)).map((n) => ({ n, b: bedtimeFor(data, n) }));
  const onTimeCount = last.filter((x) => onTime(x.b)).length;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>🛏️ Bedtime</Text>
          <Sub>Wind-down alert, then reminders until you tap “I’m in bed”</Sub>
        </View>
        <Switch value={r.bed} onValueChange={(v) => set({ bed: v })} trackColor={{ true: C.primary }} />
      </Row>
      {r.bed && (
        <>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>In bed by</Text>
            <Stepper label={fmtHM(r.bedTime)} onMinus={() => set({ bedTime: shiftTime(r.bedTime, -15) })} onPlus={() => set({ bedTime: shiftTime(r.bedTime, 15) })} />
          </Row>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontSize: 15 }}>Asleep by</Text>
              <Sub>Report card uses your watch’s sleep first</Sub>
            </View>
            <Stepper label={fmtHM(r.sleepBy)} onMinus={() => set({ sleepBy: shiftTime(r.sleepBy, -15) })} onPlus={() => set({ sleepBy: shiftTime(r.sleepBy, 15) })} />
          </Row>
          <Text style={{ color: C.text, fontSize: 15, marginTop: 4, marginBottom: 6 }}>Wind-down alert before bed</Text>
          <Segmented
            options={[0, 15, 30, 60].map((m) => ({ value: m, label: m ? `${m} min` : 'Off' }))}
            value={r.bedWindDown}
            onChange={(v) => set({ bedWindDown: v })}
          />
          <Text style={{ color: C.text, fontSize: 15, marginTop: 10, marginBottom: 6 }}>Keep nudging every 15 min after bedtime</Text>
          <Segmented
            options={[0, 1, 2, 3, 4].map((k) => ({ value: k, label: k ? `${k * 15}m` : 'Off' }))}
            value={r.bedFollowUps}
            onChange={(v) => set({ bedFollowUps: v })}
          />
          <Sub style={{ marginTop: 8 }}>
            Last 7 nights: {onTimeCount} on time. If your watch tracks sleep, Apple Health fills in nights you forget to tap.
          </Sub>
        </>
      )}
    </Card>
  );
}
