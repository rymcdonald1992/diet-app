import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { num, sumMacros, today, uid } from '../calc';
import { pickRecipePhoto, scanRecipe, ScanError, toIngredients } from '../ai';
import { perServing } from '../recipes';
import { RecipeIngredient, SavedFood } from '../types';
import { AddFoodModal, Pick } from './AddFoodModal';
import { Button, C, Card, Field, H, Row, s, Stepper, Sub } from './ui';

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
              {ingredients.map((i) => (
                <Row key={i.id} style={{ paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.line, gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, color: C.text }}>{i.name}</Text>
                    <Sub>
                      {i.amount} · {Math.round(i.calories)} cal · P {Math.round(i.protein)}g
                    </Sub>
                    {i.match ? <Sub style={{ fontSize: 12 }}>→ {i.match}</Sub> : null}
                    {i.check ? <Text style={{ fontSize: 12, color: '#B45309', fontWeight: '600' }}>⚠️ Check this one</Text> : null}
                  </View>
                  <Pressable onPress={() => setIngredients(ingredients.filter((x) => x.id !== i.id))} hitSlop={10}>
                    <Text style={{ color: C.sub, fontSize: 18 }}>✕</Text>
                  </Pressable>
                </Row>
              ))}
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
