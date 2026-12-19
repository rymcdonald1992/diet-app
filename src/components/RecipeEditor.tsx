import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { num, sumMacros, today, uid } from '../calc';
import { pickRecipePhoto, scanRecipe, ScanError, toIngredients } from '../ai';
import { perServing } from '../recipes';
import { RecipeIngredient, SavedFood } from '../types';
import { AddFoodModal, Pick } from './AddFoodModal';
import { Button, C, Card, Field, H, Row, s, Stepper, Sub } from './ui';

const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

/** The number an amount starts with and how many characters it takes: "1 1/2 cup" → 1.5, "½ cup" → 0.5, "500 g" → 500. */
function lead(amount: string): { n: number; len: number } | null {
  const t = amount.trim();
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)/); // 1 1/2
  if (m && +m[3]) return { n: +m[1] + +m[2] / +m[3], len: m[0].length };
  m = t.match(/^(\d+)\/(\d+)/); // 1/2
  if (m && +m[2]) return { n: +m[1] / +m[2], len: m[0].length };
  m = t.match(/^(\d*)\s*([¼½¾⅓⅔⅛])/); // 1½, ½
  if (m) return { n: (m[1] ? +m[1] : 0) + FRACTIONS[m[2]], len: m[0].length };
  m = t.match(/^\d+(?:[.,]\d+)?/); // 500, 1.5
  if (m) return { n: parseFloat(m[0].replace(',', '.')), len: m[0].length };
  return null;
}

export function leadingNumber(amount: string): number | null {
  const l = lead(amount);
  return l && l.n > 0 ? l.n : null;
}

/** Replace the number an amount starts with: ("500 g", 400) → "400 g". */
function withNumber(amount: string, n: number): string {
  const t = amount.trim();
  const l = lead(t);
  const r = String(Math.round(n * 100) / 100);
  return l ? r + t.slice(l.len) : `${r} × ${t}`;
}

const scaleIng = (i: RecipeIngredient, k: number): RecipeIngredient => ({
  ...i,
  calories: Math.round(i.calories * k),
  protein: Math.round(i.protein * k * 10) / 10,
  carbs: Math.round(i.carbs * k * 10) / 10,
  fat: Math.round(i.fat * k * 10) / 10,
});

/** Inline editor for one ingredient: change the amount (numbers follow) or type the numbers in. */
function IngredientEdit({ ing, onDone, onRemove }: { ing: RecipeIngredient; onDone: (i: RecipeIngredient) => void; onRemove: () => void }) {
  const [name, setName] = useState(ing.name);
  const [amount, setAmount] = useState(ing.amount.replace(/ · ".*"$/, ''));
  const [cal, setCal] = useState(String(ing.calories));
  const [p, setP] = useState(String(ing.protein));
  const [c, setC] = useState(String(ing.carbs));
  const [f, setF] = useState(String(ing.fat));
  const set = (i: RecipeIngredient) => {
    setCal(String(i.calories));
    setP(String(i.protein));
    setC(String(i.carbs));
    setF(String(i.fat));
  };
  const current = (): RecipeIngredient => ({ ...ing, name: name.trim() || ing.name, amount: amount.trim(), calories: num(cal), protein: num(p), carbs: num(c), fat: num(f) });
  /** Typing a new amount ("500 g" → "400 g") scales the numbers with it. */
  const changeAmount = (next: string) => {
    const a = leadingNumber(amount);
    const b = leadingNumber(next);
    if (a && b && a !== b) set(scaleIng(current(), b / a));
    setAmount(next);
  };
  const scaleBy = (k: number) => {
    set(scaleIng(current(), k));
    const a = leadingNumber(amount);
    if (a) setAmount(withNumber(amount, a * k));
  };
  return (
    <View style={{ borderWidth: 1.5, borderColor: C.primary, borderRadius: 10, padding: 10, marginVertical: 6 }}>
      <Field label="Ingredient" value={name} onChangeText={setName} />
      <Field label="Amount (whole recipe)" value={amount} onChangeText={changeAmount} placeholder="e.g. 500 g, 2 cups, 3 × large egg" />
      <Sub style={{ marginTop: -6, marginBottom: 8 }}>Change the number and the calories follow, or scale it:</Sub>
      <Row style={{ gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[0.5, 0.75, 1.25, 1.5, 2].map((k) => (
          <Button key={k} small kind="ghost" title={`${k}×`} onPress={() => scaleBy(k)} />
        ))}
      </Row>
      <Field label="Calories" value={cal} onChangeText={setCal} keyboardType="decimal-pad" suffix="cal" />
      <Row style={{ gap: 8 }}>
        <Field style={{ flex: 1 }} label="Protein" value={p} onChangeText={setP} keyboardType="decimal-pad" suffix="g" />
        <Field style={{ flex: 1 }} label="Carbs" value={c} onChangeText={setC} keyboardType="decimal-pad" suffix="g" />
        <Field style={{ flex: 1 }} label="Fat" value={f} onChangeText={setF} keyboardType="decimal-pad" suffix="g" />
      </Row>
      <Row style={{ gap: 8 }}>
        <Button small title="Done" onPress={() => onDone({ ...current(), check: false })} />
        <Button small kind="danger" title="Remove" onPress={onRemove} style={{ marginLeft: 'auto' }} />
      </Row>
    </View>
  );
}

type Props = {
  /** The recipe to edit, or a blank one (id '') for a new recipe. */
  food: SavedFood;
  onSave: (f: SavedFood) => void;
  onDelete?: () => void;
  onClose: () => void;
};

/** "Beef, ground … · 500 g" → name "Beef, ground …", amount "500 g"; "Egg (large egg)" ×3 → "3 × large egg". */
function toIngredient(item: Pick, n: number): RecipeIngredient {
  const name = item.name.replace(/ · [^·]+$/, '').replace(/ \([^()]*\)$/, '').trim() || item.name;
  const one = item.serving.replace(/^1 /, '');
  const amount = item.amount ? item.amount : n === 1 ? item.serving : `${Math.round(n * 100) / 100} × ${one}`;
  const r1 = (x: number) => Math.round(x * n * 10) / 10;
  return { id: uid(), name, amount, calories: Math.round(item.calories * n), protein: r1(item.protein), carbs: r1(item.carbs), fat: r1(item.fat) };
}

export function RecipeEditor({ food, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(food.name);
  const [servings, setServings] = useState(food.recipe?.servings ?? 4);
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>(food.recipe?.ingredients ?? []);
  const [instructions, setInstructions] = useState(food.recipe?.instructions ?? '');
  const [adding, setAdding] = useState(false);
  const [editingIng, setEditingIng] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const scan = async (source: 'camera' | 'library') => {
    try {
      const photo = await pickRecipePhoto(source);
      if (!photo) return;
      setScanning(true);
      const r = await scanRecipe(photo);
      const items = toIngredients(r);
      if (r.name) setName(r.name);
      if (r.servings > 0) setServings(Math.round(r.servings));
      setIngredients(items);
      if (r.instructions.length) setInstructions(r.instructions.join('\n'));
      const flagged = items.filter((i) => i.check).length;
      Alert.alert(
        'Recipe filled in',
        `${items.length} ingredients found.` +
          (flagged ? ` ${flagged} marked ⚠️ — check those amounts, or ✕ and re-add them from the database.` : '') +
          ' Look it over, then tap Save.',
      );
    } catch (e) {
      Alert.alert('Scan failed', e instanceof ScanError || e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  };
  const askScan = () =>
    Alert.alert('Scan a recipe', 'Take a photo of the recipe, or pick a photo or screenshot.', [
      { text: 'Take photo', onPress: () => scan('camera') },
      { text: 'Choose photo', onPress: () => scan('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const recipe = { servings, ingredients, instructions };
  const total = sumMacros(ingredients);
  const per = perServing(recipe);

  const save = () => {
    if (!name.trim()) {
      Alert.alert('Name your recipe', 'Give it a name so you can find it when logging.');
      return;
    }
    onSave({ ...food, name: name.trim(), serving: `1 serving (recipe makes ${servings})`, ...per, recipe });
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Row style={{ justifyContent: 'space-between', padding: 16, paddingBottom: 8 }}>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16 }}>Cancel</Text>
            </Pressable>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{food.id ? 'Edit recipe' : 'New recipe'}</Text>
            <Pressable onPress={save} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16, fontWeight: '700' }}>Save</Text>
            </Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Card>
              {scanning ? (
                <Row style={{ gap: 10, paddingVertical: 6 }}>
                  <ActivityIndicator color={C.primary} />
                  <Text style={{ color: C.text, fontSize: 15 }}>Reading recipe… (10–40 seconds)</Text>
                </Row>
              ) : (
                <>
                  <Button title="📷 Scan recipe photo" onPress={askScan} />
                  <Sub style={{ marginTop: 6 }}>AI reads the ingredients, servings and steps and fills this in for you.</Sub>
                </>
              )}
            </Card>

            <Card>
              <Field label="Recipe name" value={name} onChangeText={setName} placeholder="e.g. Turkey chili" />
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 15, color: C.text }}>Makes how many servings?</Text>
                <Stepper
                  label={String(servings)}
                  onMinus={() => setServings(Math.max(1, servings - 1))}
                  onPlus={() => setServings(servings + 1)}
                />
              </Row>
              <View style={{ backgroundColor: C.primarySoft, borderRadius: 10, padding: 10, marginTop: 12 }}>
                <Text style={{ color: C.text, fontWeight: '700' }}>
                  Per serving: {per.calories} cal · P {per.protein}g · C {per.carbs}g · F {per.fat}g
                </Text>
                <Sub>
                  Whole recipe: {Math.round(total.calories)} cal · P {Math.round(total.protein)}g
                </Sub>
              </View>
            </Card>

            <Card>
              <H>Ingredients</H>
              {!ingredients.length && <Sub style={{ marginBottom: 6 }}>Add everything that goes in, for the whole recipe.</Sub>}
              {ingredients.map((i) =>
                editingIng === i.id ? (
                  <IngredientEdit
                    key={i.id}
                    ing={i}
                    onDone={(x) => {
                      setIngredients(ingredients.map((y) => (y.id === i.id ? x : y)));
                      setEditingIng(null);
                    }}
                    onRemove={() => {
                      setIngredients(ingredients.filter((y) => y.id !== i.id));
                      setEditingIng(null);
                    }}
                  />
                ) : (
                <Row key={i.id} style={{ paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.line, gap: 8 }}>
                  <Pressable style={{ flex: 1 }} onPress={() => setEditingIng(i.id)}>
                    <Text style={{ fontSize: 15, color: C.text }}>{i.name} <Text style={{ color: C.primary, fontSize: 13 }}>✎</Text></Text>
                    <Sub>
                      {i.amount} · {Math.round(i.calories)} cal · P {Math.round(i.protein)}g
                    </Sub>
                    {i.match ? <Sub style={{ fontSize: 12 }}>→ {i.match}</Sub> : null}
                    {i.check ? <Text style={{ fontSize: 12, color: '#B45309', fontWeight: '600' }}>⚠️ Check this one: tap to fix</Text> : null}
                  </Pressable>
                  <Pressable onPress={() => setIngredients(ingredients.filter((x) => x.id !== i.id))} hitSlop={10}>
                    <Text style={{ color: C.sub, fontSize: 18 }}>✕</Text>
                  </Pressable>
                </Row>
                ),
              )}
              {ingredients.length ? <Sub style={{ marginTop: 6 }}>Tap an ingredient to change its amount or numbers.</Sub> : null}
              <Button small kind="ghost" title="+ Add ingredient" onPress={() => setAdding(true)} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
            </Card>

            <Card>
              <H>Instructions</H>
              <Sub style={{ marginBottom: 8 }}>One step per line.</Sub>
              <View style={[s.inputWrap, { alignItems: 'flex-start' }]}>
                <TextInput
                  style={[s.input, { minHeight: 160, textAlignVertical: 'top', paddingTop: 10 }]}
                  multiline
                  value={instructions}
                  onChangeText={setInstructions}
                  placeholder={'Brown the turkey in a big pot\nAdd beans, tomatoes and spices\nSimmer 30 minutes'}
                  placeholderTextColor="#9CA3AF"
                />
              </View>
            </Card>

            <Button title="Save recipe" onPress={save} />
            {onDelete && food.id ? (
              <Button
                kind="ghost"
                title="Delete recipe"
                style={{ marginTop: 8 }}
                onPress={() =>
                  Alert.alert('Delete recipe?', name, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: onDelete },
                  ])
                }
              />
            ) : null}
          </ScrollView>
          <AddFoodModal
            visible={adding}
            date={today()}
            meal="dinner"
            title="Add ingredient"
            hideMeal
            onClose={() => setAdding(false)}
            onAdd={(item, n) => setIngredients((cur) => [...cur, toIngredient(item, num(String(n)) || 1)])}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
