import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { FoodEditor } from '../components/FoodEditor';
import { RecipeEditor } from '../components/RecipeEditor';
import { Button, C, Card, Row, s, Segmented, Sub } from '../components/ui';
import { deleteFood, plannedCount, saveFood } from '../foods';
import { useStore } from '../store';
import { SavedFood } from '../types';

type Filter = 'all' | 'foods' | 'recipes';

const BLANK_FOOD: SavedFood = { id: '', name: '', serving: '1 serving', calories: 0, protein: 0, carbs: 0, fat: 0 };
const BLANK_RECIPE: SavedFood = { ...BLANK_FOOD, recipe: { servings: 4, ingredients: [], instructions: '' } };

/** ⭐ Foods tab: everything in My foods and recipes, searchable; tap one to edit it. */
export function FoodsScreen() {
  const { data, update } = useStore();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<SavedFood | null>(null);

  const nFoods = data.savedFoods.filter((f) => !f.recipe).length;
  const nRecipes = data.savedFoods.length - nFoods;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.savedFoods
      .filter((f) => (filter === 'all' ? true : filter === 'recipes' ? !!f.recipe : !f.recipe))
      .filter((f) => !q || f.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.savedFoods, query, filter]);

  const close = () => setEditing(null);
  const onSave = (f: SavedFood) => {
    update((d) => saveFood(d, f));
    close();
  };
  const onDelete = () => {
    if (editing) update((d) => deleteFood(d, editing.id));
    close();
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginBottom: 12 }}>Foods & recipes</Text>
        <Row style={{ gap: 8, marginBottom: 12 }}>
          <Button title="+ New food" style={{ flex: 1 }} onPress={() => setEditing(BLANK_FOOD)} />
          <Button title="🍳 + New recipe" style={{ flex: 1 }} onPress={() => setEditing(BLANK_RECIPE)} />
        </Row>
        <View style={[s.inputWrap, { marginBottom: 8 }]}>
          <TextInput
            placeholder={`Search ${data.savedFoods.length} foods and recipes`}
            placeholderTextColor="#9CA3AF"
            style={s.input}
            value={query}
            onChangeText={setQuery}
            clearButtonMode="while-editing"
          />
        </View>
        <View style={{ marginBottom: 12 }}>
          <Segmented
            options={[
              { value: 'all', label: `All (${data.savedFoods.length})` },
              { value: 'foods', label: `Foods (${nFoods})` },
              { value: 'recipes', label: `Recipes (${nRecipes})` },
            ]}
            value={filter}
            onChange={setFilter}
          />
        </View>
        <Card>
          {!list.length ? (
            <Sub>
              {query.trim()
                ? 'Nothing matches that. Try fewer letters.'
                : filter === 'recipes'
                  ? 'No recipes yet. Tap “🍳 + New recipe”: you can scan one from a photo.'
                  : 'Foods you save while logging or planning show up here. Tap “+ New food” to add one, or scan a label.'}
            </Sub>
          ) : (
            list.map((f, i) => (
              <Pressable
                key={f.id}
                onPress={() => setEditing(f)}
                style={({ pressed }) => ({
                  paddingVertical: 10,
                  borderBottomWidth: i === list.length - 1 ? 0 : 1,
                  borderBottomColor: C.line,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Row style={{ gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.text, fontSize: 15 }}>
                      {f.recipe ? '🍳 ' : ''}
                      {f.name}
                    </Text>
                    <Sub>
                      {f.recipe ? `per serving (makes ${f.recipe.servings})` : f.serving} · P {f.protein}g · C {f.carbs}g · F {f.fat}g
                    </Sub>
                  </View>
                  <Text style={{ color: C.text, fontWeight: '600' }}>{Math.round(f.calories)}</Text>
                  <Text style={{ color: C.sub, fontSize: 18 }}>›</Text>
                </Row>
              </Pressable>
            ))
          )}
        </Card>
        {list.length ? <Sub style={{ textAlign: 'center' }}>Tap any food or recipe to edit or delete it.</Sub> : null}
      </ScrollView>
      {editing?.recipe ? (
        <RecipeEditor food={editing} onClose={close} onDelete={onDelete} onSave={onSave} />
      ) : editing ? (
        <FoodEditor food={editing} onClose={close} onDelete={onDelete} onSave={onSave} planned={editing.id ? plannedCount(data, editing.id) : 0} />
      ) : null}
    </View>
  );
}
