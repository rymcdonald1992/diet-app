import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { uid } from '../calc';
import { FoodEntry, Meal, MEAL_LABEL, MEALS } from '../types';
import { eatenOut, estimateMeal, MEAL_WHERE, MealChat, MealItem, MealWhere, pickRecipePhoto, refineMeal } from '../ai';
import { Button, C, Card, Field, H, Row, s, Segmented, Stepper, Sub } from './ui';

type Props = {
  visible: boolean;
  date: string;
  /** Meal to log to; the user can change it. */
  meal: Meal;
  onClose: () => void;
  onLog: (entries: FoodEntry[]) => void;
  /** Type it instead of a photo: fast food or eating out, searched by name. */
  textOnly?: boolean;
};

/** Breakfast before 10:30, lunch before 3, dinner 5–9, otherwise snacks. */
export function mealForNow(d = new Date()): Meal {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 10.5) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h >= 17 && h < 21) return 'dinner';
  return 'snack';
}

/** One diary entry per item, marked one-off so they never show up as saved or recent foods. */
function toEntries(items: (MealItem & { amount: number })[], date: string, meal: Meal, where: MealWhere): FoodEntry[] {
  return items.map((i) => ({
    id: uid(),
    date,
    meal,
    name: `${i.name} (${i.portion})`,
    servings: i.amount,
    calories: i.calories,
    protein: i.protein,
    carbs: i.carbs,
    fat: i.fat,
    oneOff: true,
    out: where === 'home' ? undefined : where,
    sweet: i.sweet || undefined,
  }));
}

/** 📸 Snap a meal: photo → AI itemized estimate → answer its questions → log. */
export function MealPhotoModal({ visible, date, meal: initialMeal, onClose, onLog, textOnly }: Props) {
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [where, setWhere] = useState<MealWhere>(textOnly ? 'fast_food' : 'restaurant');
  const [place, setPlace] = useState('');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [chat, setChat] = useState<MealChat | null>(null);
  const [amounts, setAmounts] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const reset = () => {
    setPhoto(null);
    setChat(null);
    setAmounts([]);
    setAnswers({});
    setExtra('');
    setPlace('');
    setNotes('');
    setBusy(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const take = async (source: 'camera' | 'library') => {
    try {
      const p = await pickRecipePhoto(source);
      if (!p) return;
      setPhoto(p);
      await run(p);
    } catch (e) {
      Alert.alert('Estimate failed', e instanceof Error ? e.message : String(e));
    }
  };

  /** Estimate from the photo (or screenshot) plus the description, or from the description alone. */
  const run = async (p: string | null) => {
    try {
      setBusy('Estimating your meal… (20–60 seconds)');
      const c = await estimateMeal(p, where, place, notes);
      setChat(c);
      setAmounts(c.estimate.items.map(() => 1));
      setAnswers({});
    } catch (e) {
      Alert.alert('Estimate failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const refine = async () => {
    if (!chat) return;
    const qa = chat.estimate.questions.flatMap((q, i) => (answers[i] ? [{ question: q.question, answer: answers[i] }] : []));
    try {
      setBusy('Updating the estimate…');
      const c = await refineMeal(chat, qa, extra);
      setChat(c);
      setAmounts(c.estimate.items.map(() => 1));
      setAnswers({});
      setExtra('');
    } catch (e) {
      Alert.alert('Update failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const items = chat?.estimate.items ?? [];
  const total = items.reduce(
    (t, i, k) => {
      const a = amounts[k] ?? 1;
      return { cal: t.cal + i.calories * a, p: t.p + i.protein * a, c: t.c + i.carbs * a, f: t.f + i.fat * a };
    },
    { cal: 0, p: 0, c: 0, f: 0 },
  );
  const answered = Object.values(answers).some(Boolean) || !!extra.trim();

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Row style={{ justifyContent: 'space-between', padding: 16, paddingBottom: 8 }}>
            <Text style={{ fontSize: 20, fontWeight: '700', color: C.text }}>{textOnly ? '🍔 Fast food / eating out' : '📸 Snap a meal'}</Text>
            <Pressable onPress={close} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {busy ? (
              <Card>
                {photo ? <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={{ width: '100%', height: 200, borderRadius: 10, marginBottom: 12 }} /> : null}
                <Row style={{ gap: 10 }}>
                  <ActivityIndicator color={C.primary} />
                  <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>{busy}</Text>
                </Row>
              </Card>
            ) : !chat ? (
              <>
                <Card>
                  <H>Where’s it from?</H>
                  <Segmented options={MEAL_WHERE} value={where} onChange={setWhere} />
                  {eatenOut(where) ? (
                    <Sub style={{ marginTop: 8 }}>Eaten out: the estimate leans high, since restaurant food usually has more oil, butter and bigger portions.</Sub>
                  ) : null}
                  {where !== 'home' ? (
                    <Field label="Restaurant (optional)" value={place} onChangeText={setPlace} placeholder="e.g. Chipotle, Boston Pizza" style={{ marginTop: 12 }} />
                  ) : null}
                  <Field
                    label={textOnly ? 'What did you get?' : 'Describe it, or what the photo won’t show'}
                    value={notes}
                    onChangeText={setNotes}
                    placeholder={
                      textOnly
                        ? 'e.g. Big Mac meal, large fries, Coke Zero · or: 10 pc nuggets with BBQ sauce'
                        : 'e.g. 200 g raw 96/4 ground turkey, 4 corn tortillas · or: cooked in butter, just the turkey'
                    }
                    multiline
                    style={where === 'home' ? { marginTop: 12 } : undefined}
                  />
                </Card>
                {textOnly ? (
                  <>
                    <Button title="🔎 Estimate" disabled={!notes.trim()} onPress={() => run(null)} />
                    <Sub style={{ marginTop: 10, textAlign: 'center' }}>
                      Uses the chain’s published nutrition when it knows the item, then rounds up 10–15% (eating out always leans high). About 5¢ of Claude credit.
                    </Sub>
                  </>
                ) : (
                  <>
                <Button title="📷 Take photo" onPress={() => take('camera')} />
                <Button kind="ghost" title="Choose a photo or screenshot" onPress={() => take('library')} style={{ marginTop: 8 }} />
                <Button
                  kind="ghost"
                  title="✍️ Estimate from description"
                  disabled={!notes.trim()}
                  onPress={() => {
                    setPhoto(null);
                    run(null);
                  }}
                  style={{ marginTop: 8 }}
                />
                <Sub style={{ marginTop: 10, textAlign: 'center' }}>
                  A photo of the plate, a menu, a nutrition label or a screenshot (e.g. a nutrition table from a chat) all work, or just describe it. About 5–10¢ of Claude credit per estimate.
                </Sub>
                  </>
                )}
              </>
            ) : (
              <>
                <Card>
                  {photo ? <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={{ width: '100%', height: 180, borderRadius: 10, marginBottom: 12 }} /> : null}
                  <Text style={{ fontSize: 18, fontWeight: '700', color: C.text }}>{chat.estimate.meal_name}</Text>
                  <View style={{ backgroundColor: C.primarySoft, borderRadius: 10, padding: 10, marginTop: 8 }}>
                    <Text style={{ color: C.text, fontWeight: '700', fontSize: 16 }}>
                      ≈ {Math.round(total.cal)} cal · P {Math.round(total.p)}g · C {Math.round(total.c)}g · F {Math.round(total.f)}g
                    </Text>
                    {eatenOut(where) ? <Sub>Includes extra for restaurant oil, butter and portions.</Sub> : null}
                  </View>
                  {chat.estimate.note ? <Sub style={{ marginTop: 8 }}>{chat.estimate.note}</Sub> : null}
                </Card>

                {chat.estimate.questions.length ? (
                  <Card>
                    <H>A few questions to sharpen it</H>
                    {chat.estimate.questions.map((q, qi) => (
                      <View key={qi} style={{ marginBottom: 12 }}>
                        <Text style={{ fontSize: 15, color: C.text, marginBottom: 6 }}>{q.question}</Text>
                        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                          {q.options.map((o) => {
                            const on = answers[qi] === o;
                            return (
                              <Pressable
                                key={o}
                                onPress={() => setAnswers({ ...answers, [qi]: on ? '' : o })}
                                style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: on ? C.primary : C.primarySoft }}
                              >
                                <Text style={{ color: on ? '#fff' : C.primary, fontWeight: '600' }}>{o}</Text>
                              </Pressable>
                            );
                          })}
                        </Row>
                      </View>
                    ))}
                  </Card>
                ) : null}

                <Card>
                  <H>Items</H>
                  <Sub style={{ marginBottom: 6 }}>Change an amount if you ate more or less, or ✕ anything you didn’t eat.</Sub>
                  {items.map((i, k) =>
                    amounts[k] === 0 ? null : (
                      <View key={k} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
                        <Row style={{ gap: 8 }}>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 15, color: C.text }}>{i.name}</Text>
                            <Sub>
                              {i.portion} · {Math.round(i.calories * (amounts[k] ?? 1))} cal · P {Math.round(i.protein * (amounts[k] ?? 1))}g
                            </Sub>
                          </View>
                          <Pressable onPress={() => setAmounts(amounts.map((a, j) => (j === k ? 0 : a)))} hitSlop={10}>
                            <Text style={{ color: C.sub, fontSize: 18 }}>✕</Text>
                          </Pressable>
                        </Row>
                        <Stepper
                          label={`${amounts[k] ?? 1}×`}
                          onMinus={() => setAmounts(amounts.map((a, j) => (j === k ? Math.max(0.25, a - 0.25) : a)))}
                          onPlus={() => setAmounts(amounts.map((a, j) => (j === k ? a + 0.25 : a)))}
                        />
                      </View>
                    ),
                  )}
                </Card>

                <Card>
                  <H>Anything to correct?</H>
                  <View style={s.inputWrap}>
                    <TextInput
                      style={s.input}
                      value={extra}
                      onChangeText={setExtra}
                      placeholder="e.g. no bun, it was a large, shared the fries"
                      placeholderTextColor="#9CA3AF"
                    />
                  </View>
                  <Button small kind="ghost" title="↻ Update estimate" disabled={!answered} onPress={refine} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
                  {!answered ? <Sub style={{ marginTop: 6 }}>Answer a question or type a correction to update it.</Sub> : null}
                </Card>

                <Card>
                  <H>Log to</H>
                  <Segmented options={MEALS.map((m) => ({ value: m, label: MEAL_LABEL[m] }))} value={meal} onChange={setMeal} />
                  <Sub style={{ marginTop: 8 }}>Logged as a one-off: it won’t be saved to your foods.</Sub>
                </Card>
                <Button
                  title={`Log to ${MEAL_LABEL[meal]} · ${Math.round(total.cal)} cal`}
                  disabled={!items.some((_, k) => (amounts[k] ?? 1) > 0)}
                  onPress={() => {
                    onLog(toEntries(items.map((i, k) => ({ ...i, amount: amounts[k] ?? 1 })).filter((i) => i.amount > 0), date, meal, where));
                    reset();
                  }}
                />
                <Button kind="ghost" title="Start over" onPress={reset} style={{ marginTop: 8 }} />
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
