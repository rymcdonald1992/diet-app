import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { num, uid } from '../calc';
import { DB_SIZE, DbFood, forGrams, searchFoods } from '../foodDb';
import { lookupBarcode, sameBarcode } from '../barcode';
import { useStore } from '../store';
import { ScannerModal } from './ScannerModal';
import { FoodEntry, Macros, Meal, MEAL_LABEL, MEALS, SavedFood } from '../types';
import { Button, C, Field, Row, s, Segmented, Sub } from './ui';

/** A database food, or a scanned package (which may know its serving size). */
type FoodRef = DbFood & { servingGrams?: number; servingLabel?: string; barcode?: string };

export type Pick = { name: string; serving: string; savedFoodId?: string; db?: FoodRef } & Macros;

const OZ = 28.3495;

export function AddFoodModal({
  visible,
  date,
  meal: initialMeal,
  onClose,
  onAdd,
  title = 'Add food',
}: {
  visible: boolean;
  date: string;
  meal: Meal;
  onClose: () => void;
  /** When given, the picked food is handed back instead of being logged to the diary. */
  onAdd?: (item: Pick, servings: number, meal: Meal) => void;
  title?: string;
}) {
  const { data, update } = useStore();
  const [tab, setTab] = useState<'foods' | 'manual'>('foods');
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Pick | null>(null);
  const [servings, setServings] = useState('1');
  const [amount, setAmount] = useState('100');
  const [amtUnit, setAmtUnit] = useState<'g' | 'oz'>('g');
  const [saveDb, setSaveDb] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [looking, setLooking] = useState(false);
  const [pendingBarcode, setPendingBarcode] = useState<string | null>(null);

  // manual form
  const [name, setName] = useState('');
  const [serving, setServing] = useState('');
  const [cal, setCal] = useState('');
  const [p, setP] = useState('');
  const [cb, setCb] = useState('');
  const [f, setF] = useState('');
  const [save, setSave] = useState(true);

  React.useEffect(() => {
    if (visible) {
      setMeal(initialMeal);
      setTab('foods');
      setQuery('');
      setPicked(null);
      setServings('1');
      setName('');
      setServing('');
      setCal('');
      setP('');
      setCb('');
      setF('');
      setSave(true);
      setPendingBarcode(null);
      setScanning(false);
    }
  }, [visible]);

  async function handleCode(code: string) {
    // 1. A food you already saved for this barcode.
    const saved = data.savedFoods.find((x) => x.barcode && sameBarcode(code, x.barcode));
    if (saved) {
      setScanning(false);
      pick({ ...saved, savedFoodId: saved.id });
      return;
    }
    // 2. Scanned before (works offline), else 3. Open Food Facts.
    let product = Object.values(data.barcodeCache).find((x) => sameBarcode(code, x.code));
    if (!product) {
      setLooking(true);
      const res = await lookupBarcode(code);
      setLooking(false);
      if (res.status === 'found') {
        product = res.product;
        const pr = product;
        update((d) => ({ ...d, barcodeCache: { ...d.barcodeCache, [code]: pr } }));
      } else if (res.status === 'offline') {
        Alert.alert("Couldn't look it up", 'Check your internet connection and try again.');
        return;
      } else {
        setScanning(false);
        setTab('manual');
        setPendingBarcode(code);
        setName(res.status === 'no-nutrition' ? res.name : '');
        setSave(true);
        Alert.alert(
          res.status === 'no-nutrition' ? 'No nutrition info for this one' : 'Product not found',
          'Enter the calories from the label once. The app will remember this barcode next time.'
        );
        return;
      }
    }
    setScanning(false);
    const label = [product.brand, product.name].filter(Boolean).join(' ');
    pick({
      name: label,
      serving: '100 g',
      calories: product.kcal,
      protein: product.protein,
      carbs: product.carbs,
      fat: product.fat,
      db: {
        name: label,
        category: 'Scanned package',
        kcal: product.kcal,
        protein: product.protein,
        carbs: product.carbs,
        fat: product.fat,
        usda: false,
        servingGrams: product.servingGrams,
        servingLabel: product.servingLabel,
        barcode: code,
      },
    });
  }

  const list: Pick[] = useMemo(() => {
    const saved: Pick[] = data.savedFoods.map((sf) => ({ ...sf, savedFoodId: sf.id }));
    // Recent foods from the log that aren't already saved.
    const seen = new Set(saved.map((x) => x.name.toLowerCase()));
    const recent: Pick[] = [];
    for (const e of [...data.entries].reverse()) {
      const k = e.name.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      recent.push({ name: e.name, serving: 'serving', calories: e.calories, protein: e.protein, carbs: e.carbs, fat: e.fat });
      if (recent.length >= 30) break;
    }
    const all = [...saved, ...recent];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    const mine = all.filter((x) => x.name.toLowerCase().includes(q));
    const db: Pick[] =
      q.length < 2
        ? []
        : searchFoods(q).map((f) => ({
            name: f.name,
            serving: '100 g',
            calories: f.kcal,
            protein: f.protein,
            carbs: f.carbs,
            fat: f.fat,
            db: f,
          }));
    return [...mine, ...db];
  }, [data.savedFoods, data.entries, query]);

  function pick(item: Pick) {
    setPicked(item);
    setServings('1');
    setSaveDb(false);
    setAmtUnit('g');
    setAmount(String(item.db?.servingGrams ? Math.round(item.db.servingGrams * 10) / 10 : 100));
    setSaveDb(!!item.db?.barcode); // scanned packages: remember by default
  }

  const grams = picked?.db ? num(amount) * (amtUnit === 'oz' ? OZ : 1) : 0;

  function addDbFood() {
    if (!picked?.db || grams <= 0) return;
    const label = amtUnit === 'oz' ? `${num(amount)} oz` : `${Math.round(grams)} g`;
    const item: Pick = { name: `${picked.db.name} · ${label}`, serving: label, ...forGrams(picked.db, grams) };
    if (saveDb) {
      const sf: SavedFood = {
        id: uid(),
        name: item.name,
        serving: label,
        calories: item.calories,
        protein: item.protein,
        carbs: item.carbs,
        fat: item.fat,
        barcode: picked.db.barcode,
      };
      item.savedFoodId = sf.id;
      update((d) => ({ ...d, savedFoods: [...d.savedFoods, sf] }));
    }
    addEntry(item, 1);
  }

  function addEntry(item: Pick, n: number) {
    if (onAdd) {
      onAdd(item, n, meal);
      onClose();
      return;
    }
    const entry: FoodEntry = {
      id: uid(),
      date,
      meal,
      name: item.name,
      servings: n,
      calories: item.calories,
      protein: item.protein,
      carbs: item.carbs,
      fat: item.fat,
      savedFoodId: item.savedFoodId,
    };
    update((d) => ({ ...d, entries: [...d.entries, entry] }));
    onClose();
  }

  function addManual() {
    const item: Pick = {
      name: name.trim() || (pendingBarcode ? 'Scanned product' : 'Quick add'),
      serving: serving.trim() || '1 serving',
      calories: num(cal),
      protein: num(p),
      carbs: num(cb),
      fat: num(f),
    };
    if (save && (name.trim() || pendingBarcode)) {
      const sf: SavedFood = { id: uid(), ...item, barcode: pendingBarcode ?? undefined };
      item.savedFoodId = sf.id;
      update((d) => ({ ...d, savedFoods: [...d.savedFoods, sf] }));
    }
    addEntry(item, 1);
  }

  const n = num(servings) || 1;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.card }} edges={['bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Row style={{ justifyContent: 'space-between', padding: 16, paddingBottom: 8 }}>
            <Text style={{ fontSize: 20, fontWeight: '700', color: C.text }}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          </Row>
          <View style={{ paddingHorizontal: 16, gap: 8, marginBottom: 8 }}>
            <Segmented
              options={MEALS.map((m) => ({ value: m, label: MEAL_LABEL[m] }))}
              value={meal}
              onChange={setMeal}
            />
            {!picked && (
              <Segmented
                options={[
                  { value: 'foods', label: 'Search foods' },
                  { value: 'manual', label: 'Enter manually' },
                ]}
                value={tab}
                onChange={setTab}
              />
            )}
          </View>

          {picked?.db ? (
            <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
              <Text style={{ fontSize: 20, fontWeight: '700', color: C.text }}>{picked.db.name}</Text>
              <Sub style={{ marginBottom: 16 }}>
                {picked.db.category} · per 100 g: {Math.round(picked.db.kcal)} cal · P {picked.db.protein}g · C{' '}
                {picked.db.carbs}g · F {picked.db.fat}g
              </Sub>
              <Row style={{ gap: 8, alignItems: 'flex-end' }}>
                <Field
                  style={{ flex: 1 }}
                  label="How much?"
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  autoFocus
                  selectTextOnFocus
                  suffix={amtUnit}
                />
                <View style={{ width: 110, marginBottom: 12 }}>
                  <Segmented
                    options={[
                      { value: 'g', label: 'g' },
                      { value: 'oz', label: 'oz' },
                    ]}
                    value={amtUnit}
                    onChange={(u) => {
                      if (u === amtUnit) return;
                      const v = num(amount);
                      setAmount(u === 'oz' ? String(Math.round((v / OZ) * 10) / 10) : String(Math.round(v * OZ)));
                      setAmtUnit(u);
                    }}
                  />
                </View>
              </Row>
              <Row style={{ gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
                {picked.db.servingGrams && amtUnit === 'g'
                  ? [1, 2].map((k) => (
                      <Button
                        key={'s' + k}
                        small
                        title={`${k} serving${k > 1 ? 's' : ''}${k === 1 && picked.db?.servingLabel ? ` (${picked.db.servingLabel})` : ''}`}
                        onPress={() => setAmount(String(Math.round(picked.db!.servingGrams! * k * 10) / 10))}
                      />
                    ))
                  : null}
                {(amtUnit === 'g' ? [30, 50, 100, 150, 200, 250] : [1, 2, 3, 4, 6, 8]).map((v) => (
                  <Button key={v} small kind="ghost" title={`${v} ${amtUnit}`} onPress={() => setAmount(String(v))} />
                ))}
              </Row>
              {(() => {
                const m = forGrams(picked.db, grams);
                return (
                  <Text style={{ fontSize: 16, color: C.text, marginBottom: 16 }}>
                    Total: <Text style={{ fontWeight: '700' }}>{m.calories} cal</Text> · P {Math.round(m.protein)}g · C{' '}
                    {Math.round(m.carbs)}g · F {Math.round(m.fat)}g
                  </Text>
                );
              })()}
              <Row style={{ justifyContent: 'space-between', marginBottom: 16 }}>
                <Text style={{ fontSize: 15, color: C.text, flex: 1 }}>Save this amount to My foods (one tap next time)</Text>
                <Switch value={saveDb} onValueChange={setSaveDb} trackColor={{ true: C.primary }} />
              </Row>
              {!picked.db.barcode && (
                <Sub style={{ marginBottom: 12 }}>Tip: a kitchen scale is the most accurate. A fist ≈ 1 cup, a palm of meat ≈ 100 g.</Sub>
              )}
              <Button title={`Add to ${MEAL_LABEL[meal]}`} onPress={addDbFood} disabled={grams <= 0} />
              <Button title="Back" kind="ghost" style={{ marginTop: 8 }} onPress={() => setPicked(null)} />
            </ScrollView>
          ) : picked ? (
            <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
              <Text style={{ fontSize: 22, fontWeight: '700', color: C.text }}>{picked.name}</Text>
              <Sub style={{ marginBottom: 16 }}>
                Per {picked.serving}: {Math.round(picked.calories)} cal · P {picked.protein}g · C {picked.carbs}g · F{' '}
                {picked.fat}g
              </Sub>
              <Field label="Servings" value={servings} onChangeText={setServings} keyboardType="decimal-pad" autoFocus selectTextOnFocus />
              <Row style={{ gap: 8, marginBottom: 16 }}>
                {[0.5, 1, 1.5, 2].map((v) => (
                  <Button key={v} small kind="ghost" title={`${v}×`} onPress={() => setServings(String(v))} />
                ))}
              </Row>
              <Text style={{ fontSize: 16, color: C.text, marginBottom: 16 }}>
                Total: <Text style={{ fontWeight: '700' }}>{Math.round(picked.calories * n)} cal</Text> · P{' '}
                {Math.round(picked.protein * n)}g · C {Math.round(picked.carbs * n)}g · F {Math.round(picked.fat * n)}g
              </Text>
              <Button title={`Add to ${MEAL_LABEL[meal]}`} onPress={() => addEntry(picked, n)} />
              <Button title="Back" kind="ghost" style={{ marginTop: 8 }} onPress={() => setPicked(null)} />
            </ScrollView>
          ) : tab === 'foods' ? (
            <View style={{ flex: 1 }}>
              <View style={{ paddingHorizontal: 16, flexDirection: 'row', gap: 8 }}>
                <View style={[s.inputWrap, { flex: 1 }]}>
                  <TextInput
                    placeholder={`Search ${DB_SIZE.toLocaleString()} foods + yours`}
                    placeholderTextColor="#9CA3AF"
                    style={s.input}
                    value={query}
                    onChangeText={setQuery}
                    clearButtonMode="while-editing"
                  />
                </View>
                <Pressable
                  onPress={() => setScanning(true)}
                  style={({ pressed }) => ({
                    backgroundColor: C.primary,
                    borderRadius: 10,
                    paddingHorizontal: 14,
                    justifyContent: 'center',
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>▥ Scan</Text>
                </Pressable>
              </View>
              <FlatList
                data={list}
                keyboardShouldPersistTaps="handled"
                keyExtractor={(x, i) => (x.savedFoodId ?? 'r') + x.name + i}
                contentContainerStyle={{ padding: 16 }}
                ListEmptyComponent={
                  <Sub style={{ textAlign: 'center', marginTop: 24 }}>
                    {query.trim()
                      ? 'No matches. Try fewer words (e.g. "chicken breast"), or use "Enter manually".'
                      : 'Type to search the food database, e.g. "banana", "rice", "chicken breast". Foods you save and log show up here for one-tap logging.'}
                  </Sub>
                }
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => pick(item)}
                    style={({ pressed }) => ({
                      paddingVertical: 12,
                      borderBottomWidth: 1,
                      borderBottomColor: C.line,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Row style={{ justifyContent: 'space-between' }}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={{ fontSize: 16, color: C.text }}>
                          {item.savedFoodId ? '★ ' : ''}
                          {item.name}
                        </Text>
                        <Sub>
                          {item.db ? `${item.db.category} · per 100 g` : item.serving} · P {item.protein}g · C {item.carbs}g · F{' '}
                          {item.fat}g
                        </Sub>
                      </View>
                      <Text style={{ fontSize: 16, fontWeight: '600', color: C.text }}>{Math.round(item.calories)}</Text>
                    </Row>
                  </Pressable>
                )}
              />
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
              {pendingBarcode && (
                <View style={{ backgroundColor: C.primarySoft, borderRadius: 10, padding: 10, marginBottom: 12 }}>
                  <Text style={{ color: C.primary, fontWeight: '600' }}>Barcode {pendingBarcode}</Text>
                  <Sub>Enter the numbers for one serving from the label. Next time you scan it, it's one tap.</Sub>
                </View>
              )}
              <Field label="Food name" value={name} onChangeText={setName} placeholder="e.g. Greek yogurt" />
              <Field label="Serving size" value={serving} onChangeText={setServing} placeholder="e.g. 1 cup (optional)" />
              <Field label="Calories" value={cal} onChangeText={setCal} keyboardType="decimal-pad" suffix="cal" />
              <Row style={{ gap: 8 }}>
                <Field style={{ flex: 1 }} label="Protein" value={p} onChangeText={setP} keyboardType="decimal-pad" suffix="g" />
                <Field style={{ flex: 1 }} label="Carbs" value={cb} onChangeText={setCb} keyboardType="decimal-pad" suffix="g" />
                <Field style={{ flex: 1 }} label="Fat" value={f} onChangeText={setF} keyboardType="decimal-pad" suffix="g" />
              </Row>
              <Row style={{ justifyContent: 'space-between', marginBottom: 16 }}>
                <Text style={{ fontSize: 15, color: C.text }}>Save to My foods</Text>
                <Switch value={save} onValueChange={setSave} trackColor={{ true: C.primary }} />
              </Row>
              <Button title={`Add to ${MEAL_LABEL[meal]}`} onPress={addManual} disabled={!cal.trim() && !name.trim()} />
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
      <ScannerModal visible={scanning} busy={looking} onCode={handleCode} onClose={() => setScanning(false)} />
    </Modal>
  );
}
