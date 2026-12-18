import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Switch, Text, TextInput, View } from 'react-native';
import { ProfileForm } from '../components/ProfileForm';
import { Button, C, Card, Field, H, Row, s, Segmented, Sub } from '../components/ui';
import { calorieTarget, fmtHM, macroTargets, ML_PER_OZ, num, parseHM, tdee, currentWeightKg, uid } from '../calc';
import { ensurePermission } from '../reminders';
import { useStore } from '../store';
import { DEFAULT_DATA, Meal, MEAL_LABEL, MEALS, SavedFood } from '../types';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function MeScreen() {
  const { data, update, replaceAll } = useStore();
  const p = data.profile;
  const r = data.reminders;
  const target = macroTargets(data);
  const [editProfile, setEditProfile] = useState(false);
  const [newHabit, setNewHabit] = useState('');
  const [editing, setEditing] = useState<SavedFood | null>(null);
  const [override, setOverride] = useState(p.calorieOverride ? String(p.calorieOverride) : '');
  const [waterGoal, setWaterGoal] = useState(
    String(p.units === 'imperial' ? Math.round(p.waterGoalMl / ML_PER_OZ) : p.waterGoalMl)
  );

  const setReminders = (patch: Partial<typeof r>) => update((d) => ({ ...d, reminders: { ...d.reminders, ...patch } }));

  const shiftTime = (hm: string, mins: number) => {
    const { hour, minute } = parseHM(hm);
    const t = (hour * 60 + minute + mins + 1440) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };

  const turnOn = async (patch: Partial<typeof r>) => {
    const ok = await ensurePermission();
    if (!ok) {
      Alert.alert('Notifications are off', 'Turn on notifications for this app in iPhone Settings to get reminders.');
    }
    setReminders(patch);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <H>🎯 Daily targets</H>
        <Text style={{ fontSize: 30, fontWeight: '800', color: C.text }}>{target.calories} cal</Text>
        <Sub>
          Protein {target.protein}g · Carbs {target.carbs}g · Fat {target.fat}g
        </Sub>
        <Sub style={{ marginTop: 6 }}>
          You burn about {Math.round(tdee(p, currentWeightKg(data)))} cal/day.
          {p.calorieOverride ? ' Using your custom target.' : ''}
        </Sub>
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Custom calorie target (optional)"
            value={override}
            onChangeText={setOverride}
            keyboardType="number-pad"
            placeholder={String(calorieTarget({ ...data, profile: { ...p, calorieOverride: null } }))}
          />
          <Button
            small
            title="Set"
            onPress={() => update((d) => ({ ...d, profile: { ...d.profile, calorieOverride: num(override) || null } }))}
          />
        </Row>
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Water goal"
            value={waterGoal}
            onChangeText={setWaterGoal}
            keyboardType="number-pad"
            suffix={p.units === 'imperial' ? 'oz' : 'ml'}
          />
          <Button
            small
            title="Set"
            onPress={() => {
              const v = num(waterGoal);
              if (v > 0)
                update((d) => ({ ...d, profile: { ...d.profile, waterGoalMl: p.units === 'imperial' ? v * ML_PER_OZ : v } }));
            }}
          />
        </Row>
        <Button kind="ghost" title={editProfile ? 'Close profile' : 'Edit my stats & goal'} onPress={() => setEditProfile(!editProfile)} style={{ marginTop: 12 }} />
        {editProfile && (
          <ProfileForm
            profile={p}
            onSave={(np) => {
              update((d) => ({ ...d, profile: np }));
              setEditProfile(false);
            }}
          />
        )}
      </Card>

      <Card>
        <H>🔔 Reminders</H>
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, color: C.text }}>Meal reminders</Text>
            <Sub>Tells you what's on your plan at each meal time</Sub>
          </View>
          <Switch value={r.meals} onValueChange={(v) => (v ? turnOn({ meals: true }) : setReminders({ meals: false }))} trackColor={{ true: C.primary }} />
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
        <View style={{ height: 1, backgroundColor: C.line, marginVertical: 10 }} />
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, color: C.text }}>Grocery reminder</Text>
            <Sub>Weekly nudge with what's still left on your shopping list</Sub>
          </View>
          <Switch value={r.shopping} onValueChange={(v) => (v ? turnOn({ shopping: true }) : setReminders({ shopping: false }))} trackColor={{ true: C.primary }} />
        </Row>
        {r.shopping && (
          <>
            <Segmented options={WEEKDAYS.map((w, i) => ({ value: i + 1, label: w.slice(0, 2) }))} value={r.shopWeekday} onChange={(v) => setReminders({ shopWeekday: v })} />
            <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
              <Text style={{ color: C.text, fontSize: 15 }}>{WEEKDAYS[r.shopWeekday - 1]} at</Text>
              <Stepper
                label={fmtHM(r.shopTime)}
                onMinus={() => setReminders({ shopTime: shiftTime(r.shopTime, -30) })}
                onPlus={() => setReminders({ shopTime: shiftTime(r.shopTime, 30) })}
              />
            </Row>
          </>
        )}
      </Card>

      <Card>
        <H>✅ Daily habits</H>
        {p.habits.map((h) => (
          <Row key={h} style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
            <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>{h}</Text>
            <Pressable
              onPress={() => update((d) => ({ ...d, profile: { ...d.profile, habits: d.profile.habits.filter((x) => x !== h) } }))}
              hitSlop={10}
            >
              <Text style={{ color: C.sub, fontSize: 18 }}>✕</Text>
            </Pressable>
          </Row>
        ))}
        <Row style={{ gap: 8, marginTop: 8 }}>
          <View style={[s.inputWrap, { flex: 1 }]}>
            <TextInput style={s.input} placeholder="New habit" placeholderTextColor="#9CA3AF" value={newHabit} onChangeText={setNewHabit} />
          </View>
          <Button
            small
            title="Add"
            disabled={!newHabit.trim() || p.habits.includes(newHabit.trim())}
            onPress={() => {
              update((d) => ({ ...d, profile: { ...d.profile, habits: [...d.profile.habits, newHabit.trim()] } }));
              setNewHabit('');
            }}
          />
        </Row>
      </Card>

      <Card>
        <H>★ My foods ({data.savedFoods.length})</H>
        {!data.savedFoods.length && <Sub>Foods you save while logging or planning show up here.</Sub>}
        {[...data.savedFoods]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((f) => (
            <Pressable key={f.id} onPress={() => setEditing(f)}>
              <Row style={{ justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 15 }}>{f.name}</Text>
                  <Sub>
                    {f.serving} · P {f.protein}g · C {f.carbs}g · F {f.fat}g
                  </Sub>
                </View>
                <Text style={{ color: C.text, fontWeight: '600' }}>{Math.round(f.calories)}</Text>
              </Row>
            </Pressable>
          ))}
        <Button
          small
          kind="ghost"
          title="+ New food"
          style={{ marginTop: 10, alignSelf: 'flex-start' }}
          onPress={() => setEditing({ id: '', name: '', serving: '1 serving', calories: 0, protein: 0, carbs: 0, fat: 0 })}
        />
        {editing && (
          <FoodEditor
            food={editing}
            onCancel={() => setEditing(null)}
            onDelete={() => {
              update((d) => ({ ...d, savedFoods: d.savedFoods.filter((x) => x.id !== editing.id) }));
              setEditing(null);
            }}
            onSave={(f) => {
              update((d) =>
                f.id
                  ? { ...d, savedFoods: d.savedFoods.map((x) => (x.id === f.id ? f : x)) }
                  : { ...d, savedFoods: [...d.savedFoods, { ...f, id: uid() }] }
              );
              setEditing(null);
            }}
          />
        )}
      </Card>

      <Card>
        <H>💾 Your data</H>
        <Sub style={{ marginBottom: 10 }}>
          Everything is stored only on this phone. Export a backup now and then (save it to Notes or Files).
        </Sub>
        <Button kind="ghost" title="Export backup" onPress={() => Share.share({ message: JSON.stringify(data) })} />
        <Button
          kind="danger"
          title="Erase everything"
          style={{ marginTop: 8 }}
          onPress={() =>
            Alert.alert('Erase all data?', 'This deletes your logs, plans, foods and weigh-ins.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Erase', style: 'destructive', onPress: () => replaceAll(DEFAULT_DATA) },
            ])
          }
        />
      </Card>
    </ScrollView>
  );
}

function Stepper({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <Row style={{ gap: 6 }}>
      <Button small kind="ghost" title="−" onPress={onMinus} />
      <Text style={{ minWidth: 76, textAlign: 'center', fontSize: 15, fontWeight: '600', color: C.text }}>{label}</Text>
      <Button small kind="ghost" title="+" onPress={onPlus} />
    </Row>
  );
}

function FoodEditor({
  food,
  onSave,
  onCancel,
  onDelete,
}: {
  food: SavedFood;
  onSave: (f: SavedFood) => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(food.name);
  const [serving, setServing] = useState(food.serving);
  const [cal, setCal] = useState(String(food.calories || ''));
  const [p, setP] = useState(String(food.protein || ''));
  const [c, setC] = useState(String(food.carbs || ''));
  const [f, setF] = useState(String(food.fat || ''));
  return (
    <View style={{ marginTop: 12, padding: 12, backgroundColor: C.bg, borderRadius: 12 }}>
      <Field label="Name" value={name} onChangeText={setName} />
      <Field label="Serving" value={serving} onChangeText={setServing} />
      <Field label="Calories" value={cal} onChangeText={setCal} keyboardType="decimal-pad" />
      <Row style={{ gap: 8 }}>
        <Field style={{ flex: 1 }} label="Protein g" value={p} onChangeText={setP} keyboardType="decimal-pad" />
        <Field style={{ flex: 1 }} label="Carbs g" value={c} onChangeText={setC} keyboardType="decimal-pad" />
        <Field style={{ flex: 1 }} label="Fat g" value={f} onChangeText={setF} keyboardType="decimal-pad" />
      </Row>
      <Row style={{ gap: 8 }}>
        <Button
          small
          title="Save"
          disabled={!name.trim()}
          onPress={() => onSave({ ...food, name: name.trim(), serving: serving.trim() || '1 serving', calories: num(cal), protein: num(p), carbs: num(c), fat: num(f) })}
        />
        <Button small kind="ghost" title="Cancel" onPress={onCancel} />
        {food.id ? <Button small kind="danger" title="Delete" onPress={onDelete} style={{ marginLeft: 'auto' }} /> : null}
      </Row>
    </View>
  );
}
