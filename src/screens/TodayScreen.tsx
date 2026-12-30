import React, { useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { isEaten, isSkipped, plannedFor, removeEntry, setMealSkipped, togglePlanEaten } from '../actions';
import { AddFoodModal } from '../components/AddFoodModal';
import { TodoCard } from '../components/TodoCard';
import { LockBanner } from '../components/LockBanner';
import { AbsTodayCard } from '../components/AbsTodayCard';
import { WakeBanner } from '../components/WakeCard';
import { ExtraExercise } from '../components/ExtraExercise';
import { DidItCard } from '../components/DidItCard';
import { MealPhotoModal, mealForNow } from '../components/MealPhotoModal';
import { RecipeView } from '../components/RecipeView';
import { recipeFor } from '../recipes';
import { Bar, Button, C, Card, Check, H, Ring, Row, s, Sub } from '../components/ui';
import { addDays, fmtWater, macroTargets, ML_PER_OZ, num, prettyDate, sumMacros, today } from '../calc';
import { dayBalance } from '../deficit';
import { amountSuffix } from '../portions';
import { addWater as addWaterTo, waterGoalMl, waterServingMl } from '../water';
import { useStore } from '../store';
import { computeStreak } from '../streaks';
import { Meal, MEAL_LABEL, MEALS } from '../types';

export function TodayScreen() {
  const { data, update } = useStore();
  const [date, setDate] = useState(today());
  const [adding, setAdding] = useState<Meal | null>(null);
  const [snapping, setSnapping] = useState<Meal | null>(null);
  const [typing, setTyping] = useState<Meal | null>(null);
  // Recipe being viewed, and the planned item it came from (to tick it off from the recipe).
  const [viewing, setViewing] = useState<{ foodId: string; meal?: Meal; planId?: string } | null>(null);

  const entries = data.entries.filter((e) => e.date === date);
  const eaten = sumMacros(entries);
  const target = macroTargets(data, date);
  const left = target.calories - eaten.calories;
  // Deficit = that day's burn (formula resting + steps) minus what you've eaten. Green while within target, red once over.
  const bal = dayBalance(data, date);
  const watchSteps = data.health.steps[date] ?? 0;
  const added = (data.extraSteps[date] ?? []).reduce((n, x) => n + x.steps, 0);
  const totalSteps = watchSteps + added;
  const burn = bal.burned;
  const deficit = bal.deficit; // same rounding as the report card (burned and eaten each rounded first)
  // Green only when you're both in a deficit (so far) and within your target.
  const good = left >= 0 && deficit >= 0;
  const water = data.water[date] ?? 0;
  const done = data.habitsDone[date] ?? [];
  const streak = computeStreak(data, 'target');
  const glass = data.profile.units === 'imperial' ? 236.6 : 250; // 8 oz / 250 ml

  const goal = { ml: waterGoalMl(data) };
  const serving = waterServingMl(data);
  const addWater = (ml: number) => update((d) => addWaterTo(d, date, ml));
  const imperial = data.profile.units === 'imperial';
  const [otherWater, setOtherWater] = useState('');
  const [otherUnit, setOtherUnit] = useState<'oz' | 'ml'>(imperial ? 'oz' : 'ml');
  const logOther = (sign: 1 | -1) => {
    const v = num(otherWater);
    if (!(v > 0)) return;
    addWater(sign * (otherUnit === 'oz' ? v * ML_PER_OZ : v));
    setOtherWater('');
    Keyboard.dismiss();
  };

  const toggleHabit = (h: string) =>
    update((d) => {
      const cur = d.habitsDone[date] ?? [];
      return { ...d, habitsDone: { ...d.habitsDone, [date]: cur.includes(h) ? cur.filter((x) => x !== h) : [...cur, h] } };
    });

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <WakeBanner />
      <LockBanner />
      <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <Pressable onPress={() => setDate(addDays(date, -1))} hitSlop={12}>
          <Text style={{ fontSize: 22, color: C.primary }}>‹</Text>
        </Pressable>
        <Pressable onPress={() => setDate(today())}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: C.text }}>{prettyDate(date)}</Text>
        </Pressable>
        <Pressable onPress={() => setDate(addDays(date, 1))} hitSlop={12}>
          <Text style={{ fontSize: 22, color: C.primary }}>›</Text>
        </Pressable>
      </Row>

      <AbsTodayCard date={date} />
      <DidItCard date={date} />
      <TodoCard date={date} />

      <Card>
        <Row style={{ gap: 16 }}>
          <Ring value={eaten.calories} max={target.calories}>
            <Text style={{ fontSize: 28, fontWeight: '800', color: good ? C.primary : C.danger }}>
              {Math.abs(Math.round(left))}
            </Text>
            <Sub>{left < 0 ? 'over' : 'left'}</Sub>
          </Ring>
          <View style={{ flex: 1, gap: 8 }}>
            <Sub>
              {Math.round(eaten.calories)} / {target.calories} cal
            </Sub>
            <MacroRow label="Protein" value={eaten.protein} max={target.protein} color={C.protein} />
            <MacroRow label="Carbs" value={eaten.carbs} max={target.carbs} color={C.carbs} />
            <MacroRow label="Fat" value={eaten.fat} max={target.fat} color={C.fat} />
          </View>
        </Row>
        <View
          style={{
            marginTop: 14,
            borderRadius: 14,
            padding: 14,
            backgroundColor: good ? C.primarySoft : C.dangerSoft,
            borderWidth: 2,
            borderColor: good ? C.primary : C.danger,
          }}
        >
          <Row style={{ justifyContent: 'space-between' }}>
            <Stat label="🔥 Burned" value={burn} color={C.text} />
            <Text style={{ fontSize: 22, color: C.sub, fontWeight: '700' }}>−</Text>
            <Stat label="🍽️ Eaten" value={Math.round(eaten.calories)} color={C.text} />
            <Text style={{ fontSize: 22, color: C.sub, fontWeight: '700' }}>=</Text>
            <Stat label={deficit >= 0 ? 'Deficit' : 'Surplus'} value={Math.abs(deficit)} color={good ? C.primary : C.danger} />
          </Row>
          {data.health.connected || added > 0 ? (
            <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: good ? '#BBE5CB' : '#F8C4C4' }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ fontSize: 22, fontWeight: '800', color: C.text }}>👟 {totalSteps.toLocaleString()} steps</Text>
                <Sub>goal {data.profile.stepGoal.toLocaleString()}</Sub>
              </Row>
              <Sub style={{ marginTop: 2 }}>
                {added > 0 ? `${watchSteps.toLocaleString()} Apple Health + ${added.toLocaleString()} added (no watch)` : 'From Apple Health'}
              </Sub>
            </View>
          ) : null}
          <Text style={{ marginTop: 10, fontSize: 15, fontWeight: '700', color: good ? C.primary : C.danger }}>
            {good
              ? `✅ In a deficit · ${Math.round(left)} cal left before you go over target`
              : left < 0 && deficit >= 0
                ? `⚠️ ${Math.round(-left)} cal over target · deficit smaller than planned`
                : left >= 0 && bal.partial
                  ? `🚨 Ate more than you’ve burned so far · burn keeps adding up through the day`
                  : '🚨 Ate more than you burned · this day adds weight'}
          </Text>
          <Sub style={{ marginTop: 4 }}>
            {bal.source === 'steps'
              ? `Burn${bal.partial ? ' so far' : ''} = resting ${bal.resting.toLocaleString()} + ${(bal.steps ?? 0).toLocaleString()} steps (${bal.active.toLocaleString()} cal)`
              : `Burn${bal.partial ? ' so far' : ''} = resting + activity-level estimate (connect Apple Health to use steps)`}
          </Sub>
          <ExtraExercise date={date} />
        </View>
        {streak.current > 0 && (
          <View style={{ marginTop: 12, backgroundColor: '#FFF7ED', borderRadius: 10, padding: 10 }}>
            <Text style={{ color: '#C2410C', fontWeight: '600' }}>
              🔥 {streak.current}-day on-target streak{streak.todayDone ? '' : ' — stay under today to keep it'}
            </Text>
          </View>
        )}
      </Card>

      <Pressable
        onPress={() => setSnapping(mealForNow())}
        style={({ pressed }) => ({
          backgroundColor: C.primary,
          borderRadius: 14,
          paddingVertical: 14,
          alignItems: 'center',
          marginBottom: 12,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>📸 Snap a meal</Text>
        <Text style={{ color: '#E7F8EE', fontSize: 13, marginTop: 2 }}>AI estimates the calories from a photo</Text>
      </Pressable>
      <Pressable
        onPress={() => setTyping(mealForNow())}
        style={({ pressed }) => ({
          borderWidth: 2,
          borderColor: C.primary,
          borderRadius: 14,
          paddingVertical: 12,
          alignItems: 'center',
          marginTop: -4,
          marginBottom: 12,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Text style={{ color: C.primary, fontSize: 16, fontWeight: '700' }}>🍔 Fast food or eating out</Text>
        <Text style={{ color: C.sub, fontSize: 13, marginTop: 2 }}>Type what you got; AI looks it up and rounds up</Text>
      </Pressable>

      {MEALS.map((meal) => {
        const planned = plannedFor(data, date, meal);
        // Diary entries not already represented by a ticked plan item.
        const fromPlan = new Set(Object.values(data.planEaten[date] ?? {}));
        const logged = entries.filter((e) => e.meal === meal && !fromPlan.has(e.id));
        const mealCals = sumMacros(entries.filter((e) => e.meal === meal)).calories;
        // Planned foods + anything else you logged for this meal: what the meal adds up to once it's all eaten.
        const mealPlanned = sumMacros(planned).calories + sumMacros(logged).calories;
        const skipped = isSkipped(data, date, meal);
        return (
          <Card key={meal}>
            <Row style={{ justifyContent: 'space-between' }}>
              <H>{MEAL_LABEL[meal]}</H>
              <Sub>
                {skipped ? (
                  '⏭️ Skipped'
                ) : planned.length ? (
                  <>
                    <Text style={{ fontWeight: '700', color: mealCals > 0 ? C.text : C.sub }}>{Math.round(mealCals)}</Text> / {Math.round(mealPlanned)} cal
                  </>
                ) : (
                  `${Math.round(mealCals)} cal`
                )}
              </Sub>
            </Row>
            {skipped ? (
              <Sub style={{ marginTop: 4, marginBottom: 4 }}>No reminders for this meal today, and it won’t count against your report card.</Sub>
            ) : null}
            {!skipped && planned.map((p) => {
              const recipe = recipeFor(data, p.savedFoodId);
              return (
              <Pressable
                key={p.id}
                // Recipes open their ingredients and steps; the circle still ticks them off.
                onPress={() =>
                  recipe ? setViewing({ foodId: recipe.id, meal, planId: p.id }) : update((d) => togglePlanEaten(d, date, meal, p.id))
                }
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}
              >
                <Pressable onPress={() => update((d) => togglePlanEaten(d, date, meal, p.id))} hitSlop={10}>
                  <Check on={isEaten(data, date, p.id)} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: isEaten(data, date, p.id) ? C.sub : C.text }}>
                    {p.name}
                    {amountSuffix(p)}
                  </Text>
                  <Sub>
                    {recipe
                      ? `🍳 Tap for recipe · ${isEaten(data, date, p.id) ? 'eaten' : 'tap ○ when eaten'}`
                      : isEaten(data, date, p.id)
                        ? 'Eaten · logged'
                        : 'Planned — tap when eaten'}
                  </Sub>
                </View>
                <Text style={{ color: C.sub }}>{Math.round(p.calories * p.servings)}</Text>
              </Pressable>
              );
            })}
            {logged.map((e) => (
              <Pressable
                key={e.id}
                onPress={() => {
                  const r = recipeFor(data, e.savedFoodId);
                  if (r) setViewing({ foodId: r.id });
                }}
                onLongPress={() =>
                  Alert.alert('Remove food?', e.name, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => update((d) => removeEntry(d, e.id)) },
                  ])
                }
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}
              >
                <View style={{ width: 30 }}>
                  <Text style={{ color: C.primary }}>•</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: C.text }}>
                    {e.name}
                    {amountSuffix(e)}
                  </Text>
                  <Sub>
                    P {Math.round(e.protein * e.servings)}g · C {Math.round(e.carbs * e.servings)}g · F{' '}
                    {Math.round(e.fat * e.servings)}g
                  </Sub>
                </View>
                <Text style={{ color: C.text }}>{Math.round(e.calories * e.servings)}</Text>
              </Pressable>
            ))}
            {!skipped && !planned.length && !logged.length && <Sub style={{ marginBottom: 4 }}>Nothing yet</Sub>}
            <Row style={{ gap: 8, marginTop: 8 }}>
              {skipped ? (
                <Button small kind="ghost" title="↩︎ Undo skip" onPress={() => update((d) => setMealSkipped(d, date, meal, false))} />
              ) : (
                <>
                  <Button small kind="ghost" title="+ Add food" onPress={() => setAdding(meal)} />
                  <Button small kind="ghost" title="📸" onPress={() => setSnapping(meal)} />
                  <View style={{ flex: 1 }} />
                  <Button small kind="ghost" title="⏭️ Skip" onPress={() => update((d) => setMealSkipped(d, date, meal, true))} />
                </>
              )}
            </Row>
          </Card>
        );
      })}
      {entries.length > 0 && <Sub style={{ textAlign: 'center', marginBottom: 12 }}>Long-press a food to remove it</Sub>}

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H>💧 Water</H>
          <Sub>
            {fmtWater(water, data.profile.units)} / {fmtWater(goal.ml, data.profile.units)}
          </Sub>
        </Row>
        <Bar value={water} max={goal.ml} color={C.water} />
        <Row style={{ gap: 8, marginTop: 12 }}>
          <Button small kind="ghost" title="− Glass" onPress={() => addWater(-glass)} />
          <Button small title={`+ ${fmtWater(serving, data.profile.units)}`} onPress={() => addWater(serving)} style={{ flex: 1 }} />
          <Button small kind="ghost" title="+ Glass" onPress={() => addWater(glass)} />
        </Row>
        {/* Other amounts: quick picks, or type any amount */}
        <Row style={{ gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
          {(imperial ? [8, 12, 16, 20, 32] : [250, 330, 500, 750, 1000]).map((v) => (
            <Button key={v} small kind="ghost" title={`+${v}`} onPress={() => addWater(imperial ? v * ML_PER_OZ : v)} />
          ))}
        </Row>
        <Row style={{ gap: 8, marginTop: 10 }}>
          <View style={[s.inputWrap, { flex: 1 }]}>
            <TextInput
              value={otherWater}
              onChangeText={setOtherWater}
              placeholder="Other amount"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              returnKeyType="done"
              style={s.input}
            />
            {/* Tap to switch: type it in whichever unit the bottle shows */}
            <Pressable onPress={() => setOtherUnit((u) => (u === 'oz' ? 'ml' : 'oz'))} hitSlop={8} style={{ flexDirection: 'row', gap: 4 }}>
              {(['oz', 'ml'] as const).map((u) => (
                <Text
                  key={u}
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 8,
                    overflow: 'hidden',
                    color: otherUnit === u ? '#fff' : C.sub,
                    backgroundColor: otherUnit === u ? C.water : 'transparent',
                  }}
                >
                  {u}
                </Text>
              ))}
            </Pressable>
          </View>
          <Button small kind="ghost" title="− Remove" disabled={!(num(otherWater) > 0)} onPress={() => logOther(-1)} />
          <Button small title="+ Add" disabled={!(num(otherWater) > 0)} onPress={() => logOther(1)} />
        </Row>
        {num(otherWater) > 0 ? (
          <Sub style={{ marginTop: 6 }}>
            {otherUnit === 'ml'
              ? `${Math.round(num(otherWater))} ml = ${(num(otherWater) / ML_PER_OZ).toFixed(1)} oz`
              : `${num(otherWater)} oz = ${Math.round(num(otherWater) * ML_PER_OZ)} ml`}
          </Sub>
        ) : null}
      </Card>

      {data.profile.habits.length > 0 && (
        <Card>
          <H>Daily habits</H>
          {data.profile.habits.map((h) => (
            <Pressable key={h} onPress={() => toggleHabit(h)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
              <Check on={done.includes(h)} />
              <Text style={{ fontSize: 15, color: C.text, flex: 1 }}>{h}</Text>
            </Pressable>
          ))}
        </Card>
      )}

      {snapping !== null && (
        // Mounted only while open, so each snap starts fresh with the meal it was opened for.
        <MealPhotoModal
          visible
          date={date}
          meal={snapping}
          onClose={() => setSnapping(null)}
          onLog={(es) => {
            update((d) => ({ ...d, entries: [...d.entries, ...es] }));
            setSnapping(null);
          }}
        />
      )}
      {typing !== null && (
        <MealPhotoModal
          visible
          textOnly
          date={date}
          meal={typing}
          onClose={() => setTyping(null)}
          onLog={(es) => {
            update((d) => ({ ...d, entries: [...d.entries, ...es] }));
            setTyping(null);
          }}
        />
      )}
      <AddFoodModal visible={adding !== null} date={date} meal={adding ?? 'breakfast'} onClose={() => setAdding(null)} />
      {(() => {
        const food = viewing ? recipeFor(data, viewing.foodId) : null;
        const eaten = viewing?.planId ? isEaten(data, date, viewing.planId) : false;
        return (
          <RecipeView
            food={food}
            onClose={() => setViewing(null)}
            actionLabel={viewing?.planId ? (eaten ? '↩︎ Mark not eaten' : '✓ Mark eaten') : undefined}
            onAction={
              viewing?.planId && viewing.meal
                ? () => {
                    const { meal, planId } = viewing;
                    update((d) => togglePlanEaten(d, date, meal!, planId!));
                    if (!eaten) setViewing(null);
                  }
                : undefined
            }
          />
        );
      })()}
    </ScrollView>
  );
}


function MacroRow({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <View>
      <Row style={{ justifyContent: 'space-between', marginBottom: 3 }}>
        <Text style={{ fontSize: 13, color: C.text }}>{label}</Text>
        <Sub>
          {Math.round(value)} / {max}g
        </Sub>
      </Row>
      <Bar value={value} max={max} color={color} />
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontSize: 26, fontWeight: '800', color }}>{value.toLocaleString()}</Text>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.sub, marginTop: 2 }}>{label}</Text>
    </View>
  );
}
