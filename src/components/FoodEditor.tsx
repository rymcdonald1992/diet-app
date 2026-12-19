import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { num } from '../calc';
import { SavedFood } from '../types';
import { ScanLabelButton } from './ScanLabelButton';
import { Button, C, Card, Field, Row, Sub } from './ui';

type Props = {
  /** The food to edit, or a blank one (id '') for a new food. */
  food: SavedFood;
  onSave: (f: SavedFood) => void;
  onDelete?: () => void;
  onClose: () => void;
  /** How many planned meals use it, to say what saving changes. */
  planned?: number;
};

/** Full-screen sheet to add or edit one of My foods. */
export function FoodEditor({ food, onSave, onDelete, onClose, planned = 0 }: Props) {
  const [name, setName] = useState(food.name);
  const [serving, setServing] = useState(food.serving);
  const [cal, setCal] = useState(food.calories ? String(food.calories) : '');
  const [p, setP] = useState(food.protein ? String(food.protein) : '');
  const [c, setC] = useState(food.carbs ? String(food.carbs) : '');
  const [f, setF] = useState(food.fat ? String(food.fat) : '');
  const [barcode, setBarcode] = useState(food.barcode);

  const save = () => {
    if (!name.trim()) {
      Alert.alert('Name it', 'Give the food a name so you can find it when logging.');
      return;
    }
    onSave({ ...food, name: name.trim(), serving: serving.trim() || '1 serving', calories: num(cal), protein: num(p), carbs: num(c), fat: num(f), barcode });
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Row style={{ justifyContent: 'space-between', padding: 16, paddingBottom: 8 }}>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16 }}>Cancel</Text>
            </Pressable>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{food.id ? 'Edit food' : 'New food'}</Text>
            <Pressable onPress={save} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16, fontWeight: '700' }}>Save</Text>
            </Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Card>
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
              <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. 96/4 ground turkey" />
              <Field label="Serving size" value={serving} onChangeText={setServing} placeholder="e.g. 100 g, 1 cup, 1 bar (40 g)" />
              <Field label="Calories per serving" value={cal} onChangeText={setCal} keyboardType="decimal-pad" suffix="cal" />
              <Row style={{ gap: 8 }}>
                <Field style={{ flex: 1 }} label="Protein" value={p} onChangeText={setP} keyboardType="decimal-pad" suffix="g" />
                <Field style={{ flex: 1 }} label="Carbs" value={c} onChangeText={setC} keyboardType="decimal-pad" suffix="g" />
                <Field style={{ flex: 1 }} label="Fat" value={f} onChangeText={setF} keyboardType="decimal-pad" suffix="g" />
              </Row>
              {barcode ? (
                <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <Sub style={{ flex: 1 }}>Linked to barcode {barcode}: scanning it picks this food.</Sub>
                  <Button small kind="ghost" title="Unlink" onPress={() => setBarcode(undefined)} />
                </Row>
              ) : null}
              {food.id && planned ? (
                <Sub style={{ marginTop: 4 }}>
                  Used {planned}× in your weekly plan: saving updates those too. Food you already logged stays as it was.
                </Sub>
              ) : food.id ? (
                <Sub style={{ marginTop: 4 }}>Food you already logged stays as it was.</Sub>
              ) : null}
            </Card>
            <Button title={food.id ? 'Save changes' : 'Save food'} onPress={save} />
            {onDelete && food.id ? (
              <Button
                kind="ghost"
                title="Delete food"
                style={{ marginTop: 8 }}
                onPress={() =>
                  Alert.alert('Delete food?', `${name}${planned ? `\n\nIt stays in your weekly plan with its current numbers.` : ''}`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: onDelete },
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
