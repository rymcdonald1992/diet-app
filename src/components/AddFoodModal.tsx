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
import { AmountUnit, countLabel, niceQty, Portion, portionFor, ServingUnit, servingScale, unitGrams } from '../portions';
import { lookupBarcode, sameBarcode } from '../barcode';
import { useStore } from '../store';
import { ScanLabelButton } from './ScanLabelButton';
import { ScannerModal } from './ScannerModal';
import { FoodEntry, Macros, Meal, MEAL_LABEL, MEALS, SavedFood } from '../types';
import { Button, C, Field, Row, s, Segmented, Sub } from './ui';

/** A database food, or a scanned package (which may know its serving size). */
type FoodRef = DbFood & { servingGrams?: number; servingLabel?: string; barcode?: string; portion?: Portion };

/** `amount` is how it was measured ("½ cup"), when not in plain servings. */
export type Pick = { name: string; serving: string; savedFoodId?: string; db?: FoodRef; amount?: string } & Macros;

const SV_UNITS: ServingUnit[] = ['serving', 'cup', 'tbsp', 'tsp', 'ml', 'g', 'oz'];
const SV_LABEL: Record<ServingUnit, string> = { serving: 'servings', cup: 'cup', tbsp: 'tbsp', tsp: 'tsp', ml: 'mL', g: 'g', oz: 'oz' };
const SV_STEP: Record<ServingUnit, number> = { serving: 1, cup: 0.25, tbsp: 1, tsp: 1, ml: 25, g: 10, oz: 1 };
const SV_QUICK: Record<ServingUnit, number[]> = {
  serving: [0.5, 1, 1.5, 2],
  cup: [0.25, 0.5, 0.75, 1, 1.5, 2],
  tbsp: [0.5, 1, 2, 3, 4],
  tsp: [0.25, 0.5, 1, 2, 3],
  ml: [50, 125, 250, 500],
  g: [15, 30, 50, 100, 150, 200],
  oz: [1, 2, 4, 6, 8],
};

/** Round an amount the way you'd measure it in that unit. */
function roundIn(u: ServingUnit, v: number): number {
  if (u === 'g' || u === 'ml') return Math.round(v);
  if (u === 'cup' || u === 'tbsp' || u === 'tsp') return Math.round(v * 4) / 4 || Math.round(v * 100) / 100;
  return Math.round(v * 100) / 100;
}


/** − 1 + counter. */
function Stepper({ value, onChange, min = 0.5, step: by = 1 }: { value: string; onChange: (v: string) => void; min?: number; step?: number }) {
  const v = num(value) || 0;
  const step = (d: number) => onChange(String(Math.max(min, Math.round((v + d) * 100) / 100)));
  const btn = (label: string, d: number, disabled = false) => (
    <Pressable
      onPress={() => step(d)}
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
  return (
    <Row style={{ gap: 16, justifyContent: 'center', marginVertical: 8 }}>
      {btn('−', -by, v - by < min)}
      <View style={[s.inputWrap, { width: 90 }]}>
        <TextInput
          style={[s.input, { textAlign: 'center', fontSize: 24, fontWeight: '700' }]}
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          selectTextOnFocus
        />
      </View>
      {btn('+', by)}
    </Row>
  );
}

/** A database food, with its countable portion (1 egg, 1 slice) when it has one. */
function withPortion(f: DbFood): FoodRef {
  const portion = portionFor(f.name);
  return portion ? { ...f, portion, servingGrams: portion.grams, servingLabel: countLabel(portion, 1) } : f;
}

type AddFoodProps = {
  visible: boolean;
  date: string;
  meal: Meal;
  onClose: () => void;
  /** When given, the picked food is handed back instead of being logged to the diary. */
  onAdd?: (item: Pick, servings: number, meal: Meal) => void;
  title?: string;
  /** Hide the Breakfast/Lunch/… picker (e.g. when adding a recipe ingredient). */
  hideMeal?: boolean;
};

/** Rendered only while open, so every opening starts with a fresh form. */
export function AddFoodModal(props: AddFoodProps) {
  return props.visible ? <AddFoodSheet {...props} /> : null;
}

function AddFoodSheet({
  visible,
  date,
  meal: initialMeal,
  onClose,
  onAdd,
  title = 'Add food',
  hideMeal,
}: AddFoodProps) {
  const { data, update } = useStore();
  const [tab, setTab] = useState<'foods' | 'manual'>('foods');
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Pick | null>(null);
  const [servings, setServings] = useState('1');
  const [svUnit, setSvUnit] = useState<ServingUnit>('serving');
  const [amount, setAmount] = useState('100');
  const [amtUnit, setAmtUnit] = useState<AmountUnit>('g');
  const [count, setCount] = useState('1');
  const [byWeight, setByWeight] = useState(false);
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
      if (e.oneOff) continue;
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
        : searchFoods(q).map((f) => {
            const ref = withPortion(f);
            // Countable foods show one piece (1 large egg · 72 cal); everything else per 100 g.
            const m = ref.portion ? forGrams(f, ref.portion.grams) : { calories: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat };
            return { name: f.name, serving: ref.portion ? countLabel(ref.portion, 1) : '100 g', ...m, db: ref };
          });
    return [...mine, ...db];
  }, [data.savedFoods, data.entries, query]);

  function pick(item: Pick) {
    setPicked(item);
    setServings('1');
    setSvUnit('serving');
    setSaveDb(false);
    setAmtUnit('g');
    setCount('1');
    setByWeight(false);
    setAmount(String(item.db?.servingGrams ? Math.round(item.db.servingGrams * 10) / 10 : 100));
    setSaveDb(!!item.db?.barcode); // scanned packages: remember by default
  }

  const portion = picked?.db?.portion && !byWeight ? picked.db.portion : null;
  const grams = picked?.db ? (portion ? portion.grams * num(count) : num(amount) * unitGrams(picked.db.name, amtUnit)) : 0;

  function addDbFood() {
    if (!picked?.db || grams <= 0) return;
    if (portion) {
      // Logged as N pieces of one portion, so it reads "… (large egg) ×3" and saves as 1 large egg.
      const one = countLabel(portion, 1);
      const item: Pick = { name: `${picked.db.name} (${portion.unit})`, serving: one, ...forGrams(picked.db, portion.grams) };
      if (saveDb) {
        const sf: SavedFood = { id: uid(), name: item.name, serving: one, calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat };
        item.savedFoodId = sf.id;
        update((d) => ({ ...d, savedFoods: [...d.savedFoods, sf] }));
      }
      addEntry(item, num(count));
      return;
    }
    const label = amtUnit === 'g' ? `${Math.round(grams)} g` : `${num(amount)} ${amtUnit}`;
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
      onAdd(item, Math.round(n * 10000) / 10000, meal);
      onClose();
      return;
    }
    const entry: FoodEntry = {
      id: uid(),
      date,
      meal,
      name: item.name,
      servings: Math.round(n * 10000) / 10000,
      amount: item.amount,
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

  // Saved foods: measured in servings, or in cups/spoons/mL/g/oz worked out from the serving size.
  const scale = useMemo(() => (picked && !picked.db ? servingScale(picked.name, picked.serving) : null), [picked]);
  const svPer = scale?.per[svUnit] ?? 1;
  const n = svUnit === 'serving' ? num(servings) || 1 : num(servings) / svPer;
  const svAmount = svUnit === 'serving' ? undefined : `${niceQty(num(servings))} ${SV_LABEL[svUnit]}`;
  function changeSvUnit(u: ServingUnit) {
    if (u === svUnit || !scale?.per[u]) return;
    const nowServings = svUnit === 'serving' ? num(servings) || 1 : num(servings) / svPer;
    setServings(String(roundIn(u, nowServings * scale.per[u]!)));
    setSvUnit(u);
  }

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
            {!hideMeal && (
              <Segmented options={MEALS.map((m) => ({ value: m, label: MEAL_LABEL[m] }))} value={meal} onChange={setMeal} />
            )}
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
                {picked.db.category} ·{' '}
                {portion
                  ? (() => {
                      const m = forGrams(picked.db, portion.grams);
                      return `${countLabel(portion, 1)} (${portion.grams} g): ${m.calories} cal · P ${m.protein}g · C ${m.carbs}g · F ${m.fat}g`;
                    })()
                  : `per 100 g: ${Math.round(picked.db.kcal)} cal · P ${picked.db.protein}g · C ${picked.db.carbs}g · F ${picked.db.fat}g`}
              </Sub>
              {portion ? (
                <View style={{ marginBottom: 16 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, textAlign: 'center' }}>How many?</Text>
                  <Stepper value={count} onChange={setCount} />
                  <Text style={{ fontSize: 16, color: C.sub, textAlign: 'center' }}>{countLabel(portion, num(count))}</Text>
                  <Pressable onPress={() => setByWeight(true)} hitSlop={8} style={{ alignSelf: 'center', marginTop: 10 }}>
                    <Text style={{ color: C.primary, fontWeight: '600' }}>Weigh it instead (g / oz)</Text>
                  </Pressable>
                </View>
              ) : (
              <>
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
              </Row>
              <View style={{ marginBottom: 10 }}>
                <Segmented
                  options={(['g', 'oz', 'tbsp', 'tsp', 'cup'] as AmountUnit[]).map((u) => ({ value: u, label: u }))}
                  value={amtUnit}
                  onChange={(u) => {
                    if (u === amtUnit || !picked.db) return;
                    // Keep the same amount of food when switching units.
                    const g = num(amount) * unitGrams(picked.db.name, amtUnit);
                    const v = g / unitGrams(picked.db.name, u);
                    setAmount(String(u === 'g' ? Math.round(v) : u === 'oz' ? Math.round(v * 10) / 10 : Math.round(v * 4) / 4));
                    setAmtUnit(u);
                  }}
                />
                {(amtUnit === 'tbsp' || amtUnit === 'tsp' || amtUnit === 'cup') && (
                  <Sub style={{ marginTop: 6 }}>
                    ≈ {Math.round(grams * 10) / 10} g ({Math.round(unitGrams(picked.db.name, 'tbsp') * 10) / 10} g per tbsp for this food)
                  </Sub>
                )}
              </View>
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
                {({ g: [30, 50, 100, 150, 200, 250], oz: [1, 2, 3, 4, 6, 8], tbsp: [0.5, 1, 2, 3, 4], tsp: [0.25, 0.5, 1, 2, 3], cup: [0.25, 0.5, 1, 1.5, 2] } as Record<AmountUnit, number[]>)[amtUnit].map((v) => (
                  <Button key={v} small kind="ghost" title={`${v} ${amtUnit}`} onPress={() => setAmount(String(v))} />
                ))}
              </Row>
              {picked.db.portion && (
                <Pressable onPress={() => setByWeight(false)} hitSlop={8} style={{ alignSelf: 'flex-start', marginBottom: 16 }}>
                  <Text style={{ color: C.primary, fontWeight: '600' }}>Count instead ({picked.db.portion.plural})</Text>
                </Pressable>
              )}
              </>
              )}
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
                <Text style={{ fontSize: 15, color: C.text, flex: 1 }}>
                {portion ? `Save to My foods as ${countLabel(portion, 1)} (one tap next time)` : 'Save this amount to My foods (one tap next time)'}
              </Text>
                <Switch value={saveDb} onValueChange={setSaveDb} trackColor={{ true: C.primary }} />
              </Row>
              {!picked.db.barcode && !portion && (
                <Sub style={{ marginBottom: 12 }}>Tip: a kitchen scale is the most accurate. A fist ≈ 1 cup, a palm of meat ≈ 100 g.</Sub>
              )}
              <Button title={hideMeal ? 'Add' : `Add to ${MEAL_LABEL[meal]}`} onPress={addDbFood} disabled={grams <= 0} />
              <Button title="Back" kind="ghost" style={{ marginTop: 8 }} onPress={() => setPicked(null)} />
            </ScrollView>
          ) : picked ? (
            <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
              <Text style={{ fontSize: 22, fontWeight: '700', color: C.text }}>{picked.name}</Text>
              <Sub style={{ marginBottom: 16 }}>
                Per {picked.serving}: {Math.round(picked.calories)} cal · P {picked.protein}g · C {picked.carbs}g · F{' '}
                {picked.fat}g
              </Sub>
              {scale && Object.keys(scale.per).length > 1 && (
                <Row style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 12 }}>
                  {SV_UNITS.filter((u) => scale.per[u]).map((u) => {
                    const on = u === svUnit;
                    return (
                      <Pressable
                        key={u}
                        onPress={() => changeSvUnit(u)}
                        hitSlop={4}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 8,
                          borderRadius: 18,
                          backgroundColor: on ? C.primary : C.primarySoft,
                        }}
                      >
                        <Text style={{ color: on ? '#fff' : C.primary, fontWeight: '700', fontSize: 15 }}>{SV_LABEL[u]}</Text>
                      </Pressable>
                    );
                  })}
                </Row>
              )}
              <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, textAlign: 'center' }}>
                {svUnit === 'serving' ? 'How many?' : `How many ${SV_LABEL[svUnit]}?`}
              </Text>
              <Stepper
                value={servings}
                onChange={setServings}
                step={SV_STEP[svUnit]}
                min={svUnit === 'serving' ? 0.5 : SV_STEP[svUnit] < 1 ? SV_STEP[svUnit] : svUnit === 'tsp' || svUnit === 'tbsp' ? 0.25 : 1}
              />
              <Row style={{ gap: 8, marginBottom: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                {SV_QUICK[svUnit].map((v) => (
                  <Button
                    key={v}
                    small
                    kind="ghost"
                    title={svUnit === 'serving' ? `${v}×` : `${niceQty(v)} ${SV_LABEL[svUnit]}`}
                    onPress={() => setServings(String(v))}
                  />
                ))}
              </Row>
              {svUnit !== 'serving' && (
                <Sub style={{ textAlign: 'center', marginBottom: 8 }}>
                  = {Math.round(n * 100) / 100} serving{Math.round(n * 100) / 100 === 1 ? '' : 's'} of {picked.serving}
                  {scale?.guessed.includes(svUnit) ? ' (estimated for this food)' : ''}
                </Sub>
              )}
              {scale && Object.keys(scale.per).length === 1 && picked.savedFoodId && (
                <Sub style={{ textAlign: 'center', marginBottom: 8 }}>
                  To measure this in cups, spoons or grams, give it a serving size like “1 cup” or “30 g” in Me → My foods.
                </Sub>
              )}
              <Text style={{ fontSize: 16, color: C.text, marginBottom: 16, marginTop: 8 }}>
                Total: <Text style={{ fontWeight: '700' }}>{Math.round(picked.calories * n)} cal</Text> · P{' '}
                {Math.round(picked.protein * n)}g · C {Math.round(picked.carbs * n)}g · F {Math.round(picked.fat * n)}g
              </Text>
              <Button title={hideMeal ? 'Add' : `Add to ${MEAL_LABEL[meal]}`} onPress={() => addEntry({ ...picked, amount: svAmount }, n)} disabled={!(n > 0)} />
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
                          {item.savedFoodId ? (data.savedFoods.find((x) => x.id === item.savedFoodId)?.recipe ? '🍳 ' : '★ ') : ''}
                          {item.name}
                        </Text>
                        <Sub>
                          {item.db ? `${item.db.category} · ${item.db.portion ? item.serving : 'per 100 g'}` : item.serving} · P {item.protein}g · C {item.carbs}g · F{' '}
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
                  <Sub>Enter the numbers for one serving from the label. Next time you scan it, it’s one tap.</Sub>
                </View>
              )}
              <ScanLabelButton
                onResult={(l) => {
                  if (l.name) setName(l.name);
                  setServing(l.serving);
                  setCal(String(l.calories));
                  setP(String(l.protein));
                  setCb(String(l.carbs));
                  setF(String(l.fat));
                  setSave(true);
                }}
              />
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
              <Button title={hideMeal ? 'Add' : `Add to ${MEAL_LABEL[meal]}`} onPress={addManual} disabled={!cal.trim() && !name.trim()} />
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
      <ScannerModal visible={scanning} busy={looking} onCode={handleCode} onClose={() => setScanning(false)} />
    </Modal>
  );
}
