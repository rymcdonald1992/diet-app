import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { num } from '../calc';
import { measureOf, withQty } from '../portions';
import { Meal, MEAL_LABEL, MEALS, PlanItem } from '../types';
import { Button, C, Card, Field, Row, s, Segmented, Sub } from './ui';

/** The amount as typed in the box: whole g and mL, otherwise up to 2 decimals (no ½ glyphs). */
const boxQty = (v: number, unit: string) => (/^(g|ml)$/i.test(unit) ? String(Math.round(v)) : String(Math.round(v * 100) / 100));

type Props = {
  item: PlanItem;
  meal: Meal;
  dayLabel: string; // "Monday"
  onSave: (item: PlanItem, meal: Meal) => void;
  onDelete: () => void;
  onClose: () => void;
  /** Shown for recipes: opens the recipe. */
  onViewRecipe?: () => void;
};

/** Plan tab: change a planned food's amount, name or meal without deleting and re-adding it. */
export function PlanItemEditor({ item, meal: startMeal, dayLabel, onSave, onDelete, onClose, onViewRecipe }: Props) {
  const m = measureOf(item);
  const [qty, setQty] = useState(boxQty(m.qty, m.unit));
  const [name, setName] = useState(m.where === 'name' ? item.name.replace(/ · \S+ \S+$/, '') : item.name);
  const [meal, setMeal] = useState<Meal>(startMeal);

  const q = num(qty);
  const scaled = q > 0 ? withQty(item, q) : item;
  // A name with the amount baked in keeps its amount suffix; only the part before it is editable.
  const finalName = m.where === 'name' ? `${name.trim() || item.name.replace(/ · \S+ \S+$/, '')}${scaled.name.match(/ · \S+ \S+$/)?.[0] ?? ''}` : name.trim() || item.name;
  const total = (k: 'calories' | 'protein' | 'carbs' | 'fat') => Math.round(scaled[k] * scaled.servings);
  const unitLabel = m.unit === 'servings' ? (item.name.match(/\(([^)]+)\)$/)?.[1] ? `× ${item.name.match(/\(([^)]+)\)$/)![1]}` : 'servings') : m.unit;

  const step = (d: number) => setQty(boxQty(Math.max(m.step, Math.round((q + d) * 100) / 100), m.unit));
  const save = () => onSave({ ...scaled, name: finalName }, meal);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Row style={{ justifyContent: 'space-between', padding: 16, paddingBottom: 8 }}>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16 }}>Cancel</Text>
            </Pressable>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>Edit planned food</Text>
            <Pressable onPress={save} hitSlop={12} disabled={!(q > 0)}>
              <Text style={{ color: q > 0 ? C.primary : C.sub, fontSize: 16, fontWeight: '700' }}>Save</Text>
            </Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Card>
              <Sub style={{ marginBottom: 8 }}>Every {dayLabel}</Sub>
              <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, textAlign: 'center' }}>How much?</Text>
              <Row style={{ gap: 16, justifyContent: 'center', marginVertical: 10 }}>
                <RoundBtn label="−" onPress={() => step(-m.step)} disabled={q - m.step < m.step} />
                <View style={[s.inputWrap, { width: 100 }]}>
                  <TextInput
                    value={qty}
                    onChangeText={setQty}
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                    style={[s.input, { textAlign: 'center', fontSize: 22, fontWeight: '700' }]}
                  />
                </View>
                <RoundBtn label="+" onPress={() => step(m.step)} />
              </Row>
              <Text style={{ textAlign: 'center', color: C.sub, fontSize: 15, marginBottom: 12 }}>{unitLabel}</Text>
              <Text style={{ fontSize: 16, color: C.text, textAlign: 'center' }}>
                <Text style={{ fontWeight: '800' }}>{total('calories')} cal</Text> · P {total('protein')}g · C {total('carbs')}g · F {total('fat')}g
              </Text>
              {q > 0 && Math.abs(q - m.qty) > 1e-9 ? (
                <Sub style={{ textAlign: 'center', marginTop: 4 }}>
                  was {Math.round(item.calories * item.servings)} cal · P {Math.round(item.protein * item.servings)}g
                </Sub>
              ) : null}
            </Card>

            <Card>
              <Field label="Name" value={name} onChangeText={setName} />
              <Text style={{ fontSize: 13, color: C.sub, marginBottom: 6 }}>Meal</Text>
              <Segmented options={MEALS.map((x) => ({ value: x, label: MEAL_LABEL[x] }))} value={meal} onChange={setMeal} />
            </Card>

            <Sub style={{ marginBottom: 12, textAlign: 'center' }}>
              Changes this {dayLabel}’s plan only. Food already logged on Today keeps the numbers it had.
            </Sub>
            {onViewRecipe ? <Button kind="ghost" title="🍳 View recipe" onPress={onViewRecipe} style={{ marginBottom: 8 }} /> : null}
            <Button kind="danger" title="Remove from plan" onPress={onDelete} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function RoundBtn({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 52,
        height: 52,
        borderRadius: 26,
        backgroundColor: disabled ? C.line : C.primary,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ color: '#fff', fontSize: 28, fontWeight: '700', lineHeight: 32 }}>{label}</Text>
    </Pressable>
  );
}
