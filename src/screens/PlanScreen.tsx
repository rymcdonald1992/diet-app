import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { addPlanItem, copyWeek, removePlanItem, togglePlanEaten } from '../actions';
import { AddFoodModal } from '../components/AddFoodModal';
import { Button, C, Card, H, Row, Sub } from '../components/ui';
import { addDays, calorieTarget, dayNum, dayShort, today, weekDays, weekLabel, weekStart } from '../calc';
import { useStore } from '../store';
import { Meal, MEAL_LABEL, MEALS } from '../types';
import { Check } from './TodayScreen';

export function PlanScreen() {
  const { data, update } = useStore();
  const t = today();
  const [monday, setMonday] = useState(weekStart(t));
  const [selected, setSelected] = useState(t);
  const [adding, setAdding] = useState<Meal | null>(null);

  const days = weekDays(monday);
  const target = calorieTarget(data);

  const dayCals = (date: string) =>
    MEALS.flatMap((m) => data.plan[date]?.[m] ?? []).reduce((a, x) => a + x.calories * x.servings, 0);

  const goWeek = (n: number) => {
    const m = addDays(monday, 7 * n);
    setMonday(m);
    setSelected(weekDays(m).includes(t) ? t : m);
  };

  const copyLastWeek = () => {
    const prev = weekDays(addDays(monday, -7));
    const hasAny = prev.some((d) => data.plan[d]);
    if (!hasAny) {
      Alert.alert('Nothing to copy', 'Last week has no planned meals.');
      return;
    }
    Alert.alert('Copy last week?', 'This replaces any days already planned this week.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Copy', onPress: () => update((d) => copyWeek(d, prev, days)) },
    ]);
  };

  const selCals = dayCals(selected);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <Pressable onPress={() => goWeek(-1)} hitSlop={12}>
          <Text style={{ fontSize: 22, color: C.primary }}>‹</Text>
        </Pressable>
        <Text style={{ fontSize: 18, fontWeight: '700', color: C.text }}>{weekLabel(monday)}</Text>
        <Pressable onPress={() => goWeek(1)} hitSlop={12}>
          <Text style={{ fontSize: 22, color: C.primary }}>›</Text>
        </Pressable>
      </Row>

      {/* Monday → Sunday strip */}
      <Row style={{ gap: 4, marginBottom: 12 }}>
        {days.map((d) => {
          const on = d === selected;
          const cals = dayCals(d);
          const planned = cals > 0;
          return (
            <Pressable
              key={d}
              onPress={() => setSelected(d)}
              style={{
                flex: 1,
                alignItems: 'center',
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: on ? C.primary : C.card,
                borderWidth: d === t && !on ? 2 : 0,
                borderColor: C.primary,
              }}
            >
              <Text style={{ fontSize: 12, color: on ? '#fff' : C.sub }}>{dayShort(d)}</Text>
              <Text style={{ fontSize: 18, fontWeight: '700', color: on ? '#fff' : C.text }}>{dayNum(d)}</Text>
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  marginTop: 3,
                  backgroundColor: planned ? (on ? '#fff' : cals > target ? C.danger : C.primary) : 'transparent',
                }}
              />
            </Pressable>
          );
        })}
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>
            {new Date(selected + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </Text>
        </Row>
        <Sub style={{ marginTop: 4, color: selCals > target ? C.danger : C.sub }}>
          Planned {Math.round(selCals)} of {target} cal
          {selCals > target ? ' — over target' : selCals > 0 ? ` — ${Math.round(target - selCals)} to spare` : ''}
        </Sub>
      </Card>

      {MEALS.map((meal) => {
        const items = data.plan[selected]?.[meal] ?? [];
        return (
          <Card key={meal}>
            <Row style={{ justifyContent: 'space-between' }}>
              <H>{MEAL_LABEL[meal]}</H>
              <Sub>{Math.round(items.reduce((a, x) => a + x.calories * x.servings, 0))} cal</Sub>
            </Row>
            {items.map((p) => (
              <Row key={p.id} style={{ paddingVertical: 8 }}>
                <Pressable onPress={() => update((d) => togglePlanEaten(d, selected, meal, p.id))} hitSlop={8}>
                  <Check on={!!p.eaten} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: C.text }}>
                    {p.name}
                    {p.servings !== 1 ? ` ×${p.servings}` : ''}
                  </Text>
                  <Sub>
                    {Math.round(p.calories * p.servings)} cal · P {Math.round(p.protein * p.servings)}g
                  </Sub>
                </View>
                <Pressable onPress={() => update((d) => removePlanItem(d, selected, meal, p.id))} hitSlop={10}>
                  <Text style={{ fontSize: 18, color: C.sub, paddingHorizontal: 6 }}>✕</Text>
                </Pressable>
              </Row>
            ))}
            {!items.length && <Sub style={{ marginBottom: 4 }}>Nothing planned</Sub>}
            <Button small kind="ghost" title={`+ Plan ${MEAL_LABEL[meal].toLowerCase()}`} onPress={() => setAdding(meal)} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
          </Card>
        );
      })}

      <Button kind="ghost" title="Copy last week's plan into this week" onPress={copyLastWeek} />
      <Sub style={{ textAlign: 'center', marginTop: 10 }}>
        You’ll get a reminder at each meal time listing what’s planned. Everything planned this week shows up on the Shop tab.
      </Sub>

      <AddFoodModal
        visible={adding !== null}
        date={selected}
        meal={adding ?? 'breakfast'}
        title="Plan a food"
        onClose={() => setAdding(null)}
        onAdd={(item, servings, meal) =>
          update((d) =>
            addPlanItem(d, selected, meal, {
              name: item.name,
              servings,
              calories: item.calories,
              protein: item.protein,
              carbs: item.carbs,
              fat: item.fat,
              savedFoodId: item.savedFoodId,
            })
          )
        }
      />
    </ScrollView>
  );
}
