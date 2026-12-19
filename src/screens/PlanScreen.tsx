import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { addPlanItem, copyDay, plannedOn, quickLogged, quickLogPlanItem, removePlanItem, updatePlanItem } from '../actions';
import { AddFoodModal } from '../components/AddFoodModal';
import { PlanItemEditor } from '../components/PlanItemEditor';
import { RecipeView } from '../components/RecipeView';
import { recipeFor } from '../recipes';
import { Button, C, Card, H, Row, Sub } from '../components/ui';
import { macroTargets, sumMacros, today, WEEK_ORDER, WEEKDAY_LONG, weekdayOf, WEEKDAYS } from '../calc';
import { amountSuffix } from '../portions';
import { useStore } from '../store';
import { Meal, MEAL_LABEL, MEALS, PlanItem } from '../types';

const WEEKDAYS_ONLY = [1, 2, 3, 4, 5];

/** The meal plan: one fixed Monday–Sunday week that repeats every week. */
export function PlanScreen() {
  const { data, update } = useStore();
  const todayWd = weekdayOf(today());
  const [day, setDay] = useState(todayWd);
  const [adding, setAdding] = useState<Meal | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ meal: Meal; item: PlanItem } | null>(null);
  const [copying, setCopying] = useState(false);
  const [copyTo, setCopyTo] = useState<number[]>([]);
  const [copied, setCopied] = useState('');

  const goal = macroTargets(data);
  const target = goal.calories;
  const dayCals = (wd: number) =>
    MEALS.flatMap((m) => plannedOn(data, wd, m)).reduce((a, x) => a + x.calories * x.servings, 0);
  const dayCount = (wd: number) => MEALS.reduce((a, m) => a + plannedOn(data, wd, m).length, 0);
  const selCals = dayCals(day);
  const sel = sumMacros(MEALS.flatMap((m) => plannedOn(data, day, m)));

  const pickDay = (wd: number) => {
    setDay(wd);
    setCopying(false);
    setCopied('');
  };

  const doCopy = () => {
    if (!copyTo.length) return;
    update((d) => copyDay(d, day, copyTo));
    setCopied(`Copied ${WEEKDAY_LONG[day]} to ${copyTo.length === 6 ? 'every other day' : copyTo.map((d) => WEEKDAYS[d]).join(', ')}.`);
    setCopying(false);
    setCopyTo([]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text }}>My week</Text>
      <Sub style={{ marginBottom: 12 }}>The same plan every week. Tick foods off on the Today tab as you eat them, or tap + Today on any food to log it to today.</Sub>

      {/* Monday → Sunday */}
      <Row style={{ gap: 4, marginBottom: 12 }}>
        {WEEK_ORDER.map((wd) => {
          const on = wd === day;
          const cals = dayCals(wd);
          return (
            <Pressable
              key={wd}
              onPress={() => pickDay(wd)}
              style={{
                flex: 1,
                alignItems: 'center',
                paddingVertical: 10,
                borderRadius: 12,
                backgroundColor: on ? C.primary : C.card,
                borderWidth: wd === todayWd && !on ? 2 : 0,
                borderColor: C.primary,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: '700', color: on ? '#fff' : C.text }}>{WEEKDAYS[wd]}</Text>
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  marginTop: 5,
                  backgroundColor: cals > 0 ? (on ? '#fff' : cals > target ? C.danger : C.primary) : 'transparent',
                }}
              />
            </Pressable>
          );
        })}
      </Row>

      <Card>
        <Text style={{ fontSize: 18, fontWeight: '700', color: C.text }}>
          Every {WEEKDAY_LONG[day]}
          {day === todayWd ? ' (today)' : ''}
        </Text>
        <Row style={{ gap: 8, marginTop: 12 }}>
          {[
            { label: 'Calories', have: sel.calories, want: goal.calories, unit: '', min: false },
            { label: 'Protein', have: sel.protein, want: goal.protein, unit: 'g', min: true },
            { label: 'Carbs', have: sel.carbs, want: goal.carbs, unit: 'g', min: false },
            { label: 'Fat', have: sel.fat, want: goal.fat, unit: 'g', min: false },
          ].map((m) => {
            // Protein is a minimum (green once you reach it); calories go red when over.
            const hit = m.min ? m.have >= m.want : false;
            const over = !m.min && m.label === 'Calories' && m.have > m.want;
            const color = hit ? C.primary : over ? C.danger : C.text;
            return (
              <View key={m.label} style={{ flex: m.label === 'Calories' ? 1.3 : 1, backgroundColor: C.bg, borderRadius: 10, padding: 8 }}>
                <Text style={{ fontSize: 12, color: C.sub }}>{m.label}</Text>
                <Text style={{ fontSize: 17, fontWeight: '700', color }}>
                  {Math.round(m.have)}
                  {m.unit}
                </Text>
                <Text style={{ fontSize: 11, color: C.sub }}>
                  {m.min ? 'min ' : 'of '}
                  {m.want}
                  {m.unit}
                </Text>
              </View>
            );
          })}
        </Row>
        <Sub style={{ marginTop: 8, color: selCals > target || (selCals > 0 && sel.protein < goal.protein) ? C.danger : C.sub }}>
          {selCals > target
            ? `${Math.round(selCals - target)} cal over target`
            : selCals > 0
              ? `${Math.round(target - selCals)} cal to spare`
              : 'Nothing planned yet'}
          {selCals > 0 ? (sel.protein >= goal.protein ? ' · protein ✅' : ` · ${Math.round(goal.protein - sel.protein)} g protein short`) : ''}
        </Sub>
      </Card>

      {MEALS.map((meal) => {
        const items = plannedOn(data, day, meal);
        return (
          <Card key={meal}>
            <Row style={{ justifyContent: 'space-between' }}>
              <H>{MEAL_LABEL[meal]}</H>
              <Sub>
                {Math.round(items.reduce((a, x) => a + x.calories * x.servings, 0))} cal · P{' '}
                {Math.round(items.reduce((a, x) => a + x.protein * x.servings, 0))}g
              </Sub>
            </Row>
            {items.map((p) => (
              <Row key={p.id} style={{ paddingVertical: 8 }}>
                <Pressable style={{ flex: 1 }} onPress={() => setEditing({ meal, item: p })}>
                  <Text style={{ fontSize: 15, color: C.text }}>
                    {recipeFor(data, p.savedFoodId) ? '🍳 ' : ''}
                    {p.name}
                    {amountSuffix(p)}
                  </Text>
                  <Sub>
                    {Math.round(p.calories * p.servings)} cal · P {Math.round(p.protein * p.servings)}g
                    {' · tap to edit'}
                  </Sub>
                </Pressable>
                {(() => {
                  const logged = !!quickLogged(data, today(), meal, p);
                  return (
                    <Pressable
                      onPress={() => update((d) => quickLogPlanItem(d, today(), meal, p))}
                      hitSlop={8}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 8,
                        marginRight: 4,
                        backgroundColor: logged ? C.primary : C.bg,
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '600', color: logged ? '#fff' : C.primary }}>
                        {logged ? '✓ Today' : '+ Today'}
                      </Text>
                    </Pressable>
                  );
                })()}
                <Pressable onPress={() => update((d) => removePlanItem(d, day, meal, p.id))} hitSlop={10}>
                  <Text style={{ fontSize: 18, color: C.sub, paddingHorizontal: 6 }}>✕</Text>
                </Pressable>
              </Row>
            ))}
            {!items.length && <Sub style={{ marginBottom: 4 }}>Nothing planned</Sub>}
            <Button
              small
              kind="ghost"
              title={`+ Add to ${MEAL_LABEL[meal].toLowerCase()}`}
              onPress={() => setAdding(meal)}
              style={{ marginTop: 8, alignSelf: 'flex-start' }}
            />
          </Card>
        );
      })}

      {dayCount(day) > 0 && (
        <Card>
          {!copying ? (
            <>
              <Button kind="ghost" title={`Copy ${WEEKDAY_LONG[day]}’s meals to other days…`} onPress={() => setCopying(true)} />
              {!!copied && <Sub style={{ marginTop: 8, textAlign: 'center' }}>{copied}</Sub>}
            </>
          ) : (
            <>
              <H>Copy {WEEKDAY_LONG[day]} to…</H>
              <Row style={{ gap: 6, marginBottom: 10 }}>
                {WEEK_ORDER.filter((wd) => wd !== day).map((wd) => {
                  const on = copyTo.includes(wd);
                  return (
                    <Pressable
                      key={wd}
                      onPress={() => setCopyTo(on ? copyTo.filter((x) => x !== wd) : [...copyTo, wd])}
                      style={{ flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: on ? C.primary : C.bg }}
                    >
                      <Text style={{ color: on ? '#fff' : C.sub, fontWeight: '600', fontSize: 13 }}>{WEEKDAYS[wd]}</Text>
                    </Pressable>
                  );
                })}
              </Row>
              <Row style={{ gap: 8, marginBottom: 10 }}>
                <Button small kind="ghost" title="Weekdays" onPress={() => setCopyTo(WEEKDAYS_ONLY.filter((x) => x !== day))} />
                <Button small kind="ghost" title="Every day" onPress={() => setCopyTo(WEEK_ORDER.filter((x) => x !== day))} />
              </Row>
              {copyTo.some((wd) => dayCount(wd) > 0) && (
                <Sub style={{ marginBottom: 10, color: C.danger }}>This replaces what’s already planned on those days.</Sub>
              )}
              <Row style={{ gap: 8 }}>
                <Button small title="Copy" onPress={doCopy} disabled={!copyTo.length} />
                <Button small kind="ghost" title="Cancel" onPress={() => { setCopying(false); setCopyTo([]); }} />
              </Row>
            </>
          )}
        </Card>
      )}

      <Sub style={{ textAlign: 'center', marginTop: 4 }}>
        You get a reminder at each meal time with what’s planned, and the Shop tab lists everything for the week.
      </Sub>

      <RecipeView food={recipeFor(data, viewing ?? undefined)} onClose={() => setViewing(null)} />
      {editing ? (
        <PlanItemEditor
          key={editing.item.id}
          item={editing.item}
          meal={editing.meal}
          dayLabel={WEEKDAY_LONG[day]}
          onClose={() => setEditing(null)}
          onSave={(item, toMeal) => {
            update((d) => updatePlanItem(d, day, editing.meal, item, toMeal));
            setEditing(null);
          }}
          onDelete={() => {
            update((d) => removePlanItem(d, day, editing.meal, editing.item.id));
            setEditing(null);
          }}
          onViewRecipe={
            recipeFor(data, editing.item.savedFoodId)
              ? () => {
                  const id = editing.item.savedFoodId ?? null;
                  setEditing(null);
                  // Let the edit sheet finish closing before the recipe sheet opens (iOS shows one at a time).
                  setTimeout(() => setViewing(id), 450);
                }
              : undefined
          }
        />
      ) : null}
      <AddFoodModal
        visible={adding !== null}
        date={today()}
        meal={adding ?? 'breakfast'}
        title={`Add to every ${WEEKDAY_LONG[day]}`}
        onClose={() => setAdding(null)}
        onAdd={(item, servings, meal) =>
          update((d) =>
            addPlanItem(d, day, meal, {
              name: item.name,
              servings,
              amount: item.amount,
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
