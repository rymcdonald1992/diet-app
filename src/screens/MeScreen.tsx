import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { ProfileForm } from '../components/ProfileForm';
import { RecipeEditor } from '../components/RecipeEditor';
import { ScanLabelButton } from '../components/ScanLabelButton';
import { Button, C, Card, Field, H, Row, s, Sub } from '../components/ui';
import { calorieTarget, dailyBurn, macroTargets, ML_PER_OZ, num, uid } from '../calc';
import { WorkoutsCard } from '../components/WorkoutsCard';
import { HealthCard } from '../components/HealthCard';
import { DB_CREDIT } from '../foodDb';
import { checkForUpdateNow, restartIntoUpdate, updateDetails, versionLabel } from '../updates';
import { clearApiKey, getApiKey, setApiKey } from '../ai';
import { useStore } from '../store';
import { DEFAULT_DATA, SavedFood } from '../types';

export function MeScreen() {
  const { data, update, replaceAll } = useStore();
  const p = data.profile;
  const target = macroTargets(data);
  const [editProfile, setEditProfile] = useState(false);
  const [newHabit, setNewHabit] = useState('');
  const [editing, setEditing] = useState<SavedFood | null>(null);
  const [editingRecipe, setEditingRecipe] = useState<SavedFood | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [checking, setChecking] = useState(false);
  const [updateStatus, setUpdateStatus] = useState('');
  const [keyText, setKeyText] = useState('');
  useEffect(() => {
    getApiKey().then((k) => setHasKey(!!k)).catch(() => {});
  }, []);
  const [override, setOverride] = useState(p.calorieOverride ? String(p.calorieOverride) : '');
  const [stepGoalText, setStepGoalText] = useState(String(p.stepGoal));
  const [proteinText, setProteinText] = useState(String(p.proteinMinG));
  const [waterGoalText, setWaterGoalText] = useState(
    String(p.units === 'imperial' ? Math.round(p.waterGoalMl / ML_PER_OZ) : p.waterGoalMl)
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <H>🎯 Daily targets</H>
        <Text style={{ fontSize: 30, fontWeight: '800', color: C.text }}>{target.calories} cal</Text>
        <Sub>
          Protein {target.protein}g · Carbs {target.carbs}g · Fat {target.fat}g
        </Sub>
        <Sub style={{ marginTop: 6 }}>
          You burn about {Math.round(dailyBurn(data).kcal)} cal/day{dailyBurn(data).fromHealth ? ' (from Apple Health)' : ' (estimated from your activity level)'}.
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
            label="Daily water goal (1 gallon = 128 oz)"
            value={waterGoalText}
            onChangeText={setWaterGoalText}
            keyboardType="number-pad"
            suffix={p.units === 'imperial' ? 'oz' : 'ml'}
          />
          <Button
            small
            title="Set"
            onPress={() => {
              const v = num(waterGoalText);
              if (v > 0) update((d) => ({ ...d, profile: { ...d.profile, waterGoalMl: p.units === 'imperial' ? v * ML_PER_OZ : v } }));
            }}
          />
        </Row>
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Protein: at least"
            value={proteinText}
            onChangeText={setProteinText}
            keyboardType="number-pad"
            suffix="g / day"
          />
          <Button
            small
            title="Set"
            onPress={() => {
              const v = Math.round(num(proteinText));
              if (v >= 0) update((d) => ({ ...d, profile: { ...d.profile, proteinMinG: v } }));
            }}
          />
        </Row>
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Daily steps goal"
            value={stepGoalText}
            onChangeText={setStepGoalText}
            keyboardType="number-pad"
          />
          <Button
            small
            title="Set"
            onPress={() => {
              const v = Math.round(num(stepGoalText));
              if (v > 0) update((d) => ({ ...d, profile: { ...d.profile, stepGoal: v } }));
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

      <WorkoutsCard />

      <HealthCard />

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
        <H>🤖 AI scanning</H>
        {hasKey ? (
          <>
            <Sub>API key saved ✓ (kept in your iPhone’s Keychain). Use 📷 Scan nutrition label in + New food or Enter manually, and 📷 Scan recipe photo in 🍳 + New recipe.</Sub>
            <Button
              small
              kind="ghost"
              title="Remove key"
              style={{ marginTop: 10, alignSelf: 'flex-start' }}
              onPress={() =>
                Alert.alert('Remove API key?', 'Recipe scanning stops working until you add a key again.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => clearApiKey().then(() => setHasKey(false)) },
                ])
              }
            />
          </>
        ) : (
          <>
            <Sub style={{ marginBottom: 8 }}>
              Paste an API key from console.anthropic.com → API Keys. Each recipe photo costs about 3–5¢ of your Console credit; a nutrition label about 1–2¢.
            </Sub>
            <View style={s.inputWrap}>
              <TextInput
                style={s.input}
                value={keyText}
                onChangeText={setKeyText}
                placeholder="sk-ant-…"
                placeholderTextColor="#9CA3AF"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <Button
              small
              title="Save key"
              style={{ marginTop: 10, alignSelf: 'flex-start' }}
              onPress={async () => {
                const k = keyText.trim();
                if (!k.startsWith('sk-ant-')) {
                  Alert.alert('That doesn’t look like a key', 'Claude API keys start with sk-ant-.');
                  return;
                }
                await setApiKey(k);
                setKeyText('');
                setHasKey(true);
              }}
            />
          </>
        )}
      </Card>

      <Card>
        <H>★ My foods & recipes ({data.savedFoods.length})</H>
        {!data.savedFoods.length && <Sub>Foods you save while logging or planning show up here.</Sub>}
        {[...data.savedFoods]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((f) => (
            <Pressable key={f.id} onPress={() => (f.recipe ? setEditingRecipe(f) : setEditing(f))}>
              <Row style={{ justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 15 }}>
                    {f.recipe ? '🍳 ' : ''}
                    {f.name}
                  </Text>
                  <Sub>
                    {f.recipe ? `per serving (makes ${f.recipe.servings})` : f.serving} · P {f.protein}g · C {f.carbs}g · F {f.fat}g
                  </Sub>
                </View>
                <Text style={{ color: C.text, fontWeight: '600' }}>{Math.round(f.calories)}</Text>
              </Row>
            </Pressable>
          ))}
        <Row style={{ gap: 8, marginTop: 10 }}>
          <Button
            small
            kind="ghost"
            title="+ New food"
            onPress={() => setEditing({ id: '', name: '', serving: '1 serving', calories: 0, protein: 0, carbs: 0, fat: 0 })}
          />
          <Button
            small
            kind="ghost"
            title="🍳 + New recipe"
            onPress={() =>
              setEditingRecipe({
                id: '',
                name: '',
                serving: '1 serving',
                calories: 0,
                protein: 0,
                carbs: 0,
                fat: 0,
                recipe: { servings: 4, ingredients: [], instructions: '' },
              })
            }
          />
        </Row>
        {editingRecipe && (
          <RecipeEditor
            food={editingRecipe}
            onClose={() => setEditingRecipe(null)}
            onDelete={() => {
              update((d) => ({ ...d, savedFoods: d.savedFoods.filter((x) => x.id !== editingRecipe.id) }));
              setEditingRecipe(null);
            }}
            onSave={(f) => {
              update((d) => {
                if (!f.id) return { ...d, savedFoods: [...d.savedFoods, { ...f, id: uid() }] };
                // Keep planned meals that use this recipe in step with its new numbers.
                const weekPlan = Object.fromEntries(
                  Object.entries(d.weekPlan).map(([wd, day]) => [
                    wd,
                    Object.fromEntries(
                      Object.entries(day).map(([meal, items]) => [
                        meal,
                        (items ?? []).map((x) =>
                          x.savedFoodId === f.id
                            ? { ...x, name: f.name, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat }
                            : x
                        ),
                      ])
                    ),
                  ])
                );
                return { ...d, weekPlan, savedFoods: d.savedFoods.map((x) => (x.id === f.id ? f : x)) };
              });
              setEditingRecipe(null);
            }}
          />
        )}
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
        <Sub style={{ marginBottom: 10 }}>{DB_CREDIT} Barcode data: Open Food Facts (openfoodfacts.org), ODbL.</Sub>
        <Sub>{versionLabel()}</Sub>
        {updateDetails() ? <Sub style={{ fontSize: 12 }}>{updateDetails()}</Sub> : null}
        <Row style={{ gap: 8, marginTop: 6, marginBottom: 10, flexWrap: 'wrap' }}>
          <Button
            small
            kind="ghost"
            title={checking ? 'Checking…' : 'Check for updates'}
            disabled={checking}
            onPress={async () => {
              setChecking(true);
              const r = await checkForUpdateNow();
              setChecking(false);
              setUpdateStatus(r.status);
              if (r.ready)
                Alert.alert('Update ready', 'Restart into the new version now?', [
                  { text: 'Later', style: 'cancel' },
                  { text: 'Restart now', onPress: () => restartIntoUpdate().catch(() => {}) },
                ]);
            }}
          />
        </Row>
        {updateStatus ? <Sub style={{ marginBottom: 10, fontSize: 12 }}>{updateStatus}</Sub> : null}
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
      <ScanLabelButton
        onResult={(l) => {
          if (l.name) setName(l.name);
          setServing(l.serving);
          setCal(String(l.calories));
          setP(String(l.protein));
          setC(String(l.carbs));
          setF(String(l.fat));
        }}
      />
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
