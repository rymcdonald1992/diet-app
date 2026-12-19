import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { isEaten, plannedFor, removeEntry, togglePlanEaten } from '../actions';
import { AddFoodModal } from '../components/AddFoodModal';
import { DidItCard } from '../components/DidItCard';
import { Bar, Button, C, Card, Check, H, Ring, Row, Sub } from '../components/ui';
import { addDays, currentWeightKg, dailyBurn, fmtHM, fmtWater, macroTargets, prettyDate, sumMacros, today, workoutKcal } from '../calc';
import { addWater as addWaterTo, waterGoalMl, waterServingMl, workoutsOn } from '../water';
import { useStore } from '../store';
import { computeStreak } from '../streaks';
import { Meal, MEAL_LABEL, MEALS } from '../types';

export function TodayScreen() {
  const { data, update } = useStore();
  const [date, setDate] = useState(today());
  const [adding, setAdding] = useState<Meal | null>(null);

  const entries = data.entries.filter((e) => e.date === date);
  const eaten = sumMacros(entries);
  const target = macroTargets(data);
  const left = target.calories - eaten.calories;
  // Deficit = what you burn in a day minus what you've eaten. Green while you're within target, red once over.
  const burnInfo = dailyBurn(data);
  const burn = Math.round(burnInfo.kcal);
  const deficit = Math.round(burn - eaten.calories);
  const good = left >= 0;
  const water = data.water[date] ?? 0;
  const done = data.habitsDone[date] ?? [];
  const streak = computeStreak(data, 'target');
  const glass = data.profile.units === 'imperial' ? 236.6 : 250; // 8 oz / 250 ml

  const goal = { ml: waterGoalMl(data) };
  const serving = waterServingMl(data);
  const workouts = workoutsOn(data, date);
  const kg = currentWeightKg(data);
  const addWater = (ml: number) => update((d) => addWaterTo(d, date, ml));

  const toggleHabit = (h: string) =>
    update((d) => {
      const cur = d.habitsDone[date] ?? [];
      return { ...d, habitsDone: { ...d.habitsDone, [date]: cur.includes(h) ? cur.filter((x) => x !== h) : [...cur, h] } };
    });

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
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

      <DidItCard date={date} />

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
          <Text style={{ marginTop: 10, fontSize: 15, fontWeight: '700', color: good ? C.primary : C.danger }}>
            {good
              ? `✅ In a deficit · ${Math.round(left)} cal left before you go over target`
              : deficit > 0
                ? `⚠️ ${Math.round(-left)} cal over target · deficit smaller than planned`
                : '🚨 Ate more than you burn · this day adds weight'}
          </Text>
          <Sub style={{ marginTop: 4 }}>
            {burnInfo.fromHealth ? 'Burn = resting + your 7-day average active calories (Apple Health)' : 'Burn estimated from your activity level'}
            {data.health.connected && data.health.todayActive !== null && date === today() ? ` · ❤️ ${data.health.todayActive} active so far today` : ''}
          </Sub>
        </View>
        {streak.current > 0 && (
          <View style={{ marginTop: 12, backgroundColor: '#FFF7ED', borderRadius: 10, padding: 10 }}>
            <Text style={{ color: '#C2410C', fontWeight: '600' }}>
              🔥 {streak.current}-day on-target streak{streak.todayDone ? '' : ' — stay under today to keep it'}
            </Text>
          </View>
        )}
      </Card>

      {MEALS.map((meal) => {
        const planned = plannedFor(data, date, meal);
        // Diary entries not already represented by a ticked plan item.
        const fromPlan = new Set(Object.values(data.planEaten[date] ?? {}));
        const logged = entries.filter((e) => e.meal === meal && !fromPlan.has(e.id));
        const mealCals = sumMacros(entries.filter((e) => e.meal === meal)).calories;
        return (
          <Card key={meal}>
            <Row style={{ justifyContent: 'space-between' }}>
              <H>{MEAL_LABEL[meal]}</H>
              <Sub>{Math.round(mealCals)} cal</Sub>
            </Row>
            {planned.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => update((d) => togglePlanEaten(d, date, meal, p.id))}
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}
              >
                <Check on={isEaten(data, date, p.id)} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: isEaten(data, date, p.id) ? C.sub : C.text }}>
                    {p.name}
                    {p.servings !== 1 ? ` ×${p.servings}` : ''}
                  </Text>
                  <Sub>{isEaten(data, date, p.id) ? 'Eaten · logged' : 'Planned — tap when eaten'}</Sub>
                </View>
                <Text style={{ color: C.sub }}>{Math.round(p.calories * p.servings)}</Text>
              </Pressable>
            ))}
            {logged.map((e) => (
              <Pressable
                key={e.id}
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
                    {e.servings !== 1 ? ` ×${e.servings}` : ''}
                  </Text>
                  <Sub>
                    P {Math.round(e.protein * e.servings)}g · C {Math.round(e.carbs * e.servings)}g · F{' '}
                    {Math.round(e.fat * e.servings)}g
                  </Sub>
                </View>
                <Text style={{ color: C.text }}>{Math.round(e.calories * e.servings)}</Text>
              </Pressable>
            ))}
            {!planned.length && !logged.length && <Sub style={{ marginBottom: 4 }}>Nothing yet</Sub>}
            <Button small kind="ghost" title="+ Add food" onPress={() => setAdding(meal)} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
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
        {workouts
          .filter((w) => !w.tracked)
          .map((w) => (
            <Text key={w.id} style={{ marginTop: 6, color: C.text, fontSize: 13 }}>
              {w.emoji} {w.name} today at {fmtHM(w.time)}: about {Math.round(workoutKcal(w, kg))} cal burned that your watch won’t see.
            </Text>
          ))}
        <Row style={{ gap: 8, marginTop: 12 }}>
          <Button small kind="ghost" title="− Glass" onPress={() => addWater(-glass)} />
          <Button small title={`+ ${fmtWater(serving, data.profile.units)}`} onPress={() => addWater(serving)} style={{ flex: 1 }} />
          <Button small kind="ghost" title="+ Glass" onPress={() => addWater(glass)} />
        </Row>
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

      <AddFoodModal visible={adding !== null} date={date} meal={adding ?? 'breakfast'} onClose={() => setAdding(null)} />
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
