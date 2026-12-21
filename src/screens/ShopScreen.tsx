import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, C, Card, H, Row, s, Sub, Check } from '../components/ui';
import { addDays, today, uid, weekLabel } from '../calc';
import { shoppingWeekFor } from '../reminders';
import { ShopItem, shoppingList, usesLabel } from '../shopping';
import { useStore } from '../store';

export function ShopScreen() {
  const { data, update } = useStore();
  const [monday, setMonday] = useState(shoppingWeekFor(today()));
  const [extra, setExtra] = useState('');

  const [showPantry, setShowPantry] = useState(false);
  const all = shoppingList(data, monday);
  const items = all.filter((x) => !x.pantry);
  const pantry = all.filter((x) => x.pantry);
  const setPantry = (x: ShopItem, atHome: boolean) =>
    update((d) => ({ ...d, shopPantry: { ...d.shopPantry, [x.key]: atHome } }));
  const checked = new Set(data.shopChecked[monday] ?? []);
  const toBuy = items.filter((x) => !checked.has(x.key));
  const got = items.filter((x) => checked.has(x.key));

  const toggle = (key: string) =>
    update((d) => {
      const cur = d.shopChecked[monday] ?? [];
      return {
        ...d,
        shopChecked: { ...d.shopChecked, [monday]: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key] },
      };
    });

  const addExtra = () => {
    const name = extra.trim();
    if (!name) return;
    update((d) => ({
      ...d,
      shopExtras: { ...d.shopExtras, [monday]: [...(d.shopExtras[monday] ?? []), { id: uid(), name }] },
    }));
    setExtra('');
  };

  const removeExtra = (key: string) =>
    update((d) => ({
      ...d,
      shopExtras: { ...d.shopExtras, [monday]: (d.shopExtras[monday] ?? []).filter((x) => `x:${x.id}` !== key) },
      shopChecked: { ...d.shopChecked, [monday]: (d.shopChecked[monday] ?? []).filter((k) => k !== key) },
    }));

  const renderItem = (x: ShopItem) => (
    <Row key={x.key} style={{ paddingVertical: 9 }}>
      <Pressable onPress={() => toggle(x.key)} style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
        <Check on={checked.has(x.key)} />
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontSize: 16,
              color: checked.has(x.key) ? C.sub : C.text,
              textDecorationLine: checked.has(x.key) ? 'line-through' : 'none',
            }}
          >
            {x.name}
          </Text>
          <Sub>{usesLabel(x)}</Sub>
        </View>
      </Pressable>
      {!x.extra && (
        <Pressable onPress={() => setPantry(x, true)} hitSlop={8}>
          <Text style={{ fontSize: 13, color: C.sub, paddingHorizontal: 6 }}>🏠 Have it</Text>
        </Pressable>
      )}
      {x.extra && (
        <Pressable onPress={() => removeExtra(x.key)} hitSlop={10}>
          <Text style={{ fontSize: 18, color: C.sub, paddingHorizontal: 6 }}>✕</Text>
        </Pressable>
      )}
    </Row>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
        <Pressable onPress={() => setMonday(addDays(monday, -7))} hitSlop={12}>
          <Text style={{ fontSize: 22, color: C.primary }}>‹</Text>
        </Pressable>
        <Text style={{ fontSize: 18, fontWeight: '700', color: C.text }}>{weekLabel(monday)}</Text>
        <Pressable onPress={() => setMonday(addDays(monday, 7))} hitSlop={12}>
          <Text style={{ fontSize: 22, color: C.primary }}>›</Text>
        </Pressable>
      </Row>
      <Sub style={{ textAlign: 'center', marginBottom: 12 }}>
        {items.length ? `${got.length} of ${items.length} in the cart` : 'Built from your weekly meal plan · check marks reset each week'}
      </Sub>

      <Card>
        <H>🛒 To buy ({toBuy.length})</H>
        {toBuy.map(renderItem)}
        {!toBuy.length && (
          <Sub>{items.length ? 'All done — you got everything! 🎉' : 'Your weekly plan is empty. Fill in the Plan tab and your list builds itself.'}</Sub>
        )}
        <Row style={{ gap: 8, marginTop: 12 }}>
          <View style={[s.inputWrap, { flex: 1 }]}>
            <TextInput
              placeholder="Add something else (e.g. paper towels)"
              placeholderTextColor="#9CA3AF"
              style={s.input}
              value={extra}
              onChangeText={setExtra}
              onSubmitEditing={addExtra}
              returnKeyType="done"
            />
          </View>
          <Button small title="Add" onPress={addExtra} disabled={!extra.trim()} />
        </Row>
      </Card>

      {got.length > 0 && (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H>In the cart ({got.length})</H>
            <Pressable onPress={() => update((d) => ({ ...d, shopChecked: { ...d.shopChecked, [monday]: [] } }))}>
              <Text style={{ color: C.primary, fontWeight: '600' }}>Uncheck all</Text>
            </Pressable>
          </Row>
          {got.map(renderItem)}
        </Card>
      )}
      {pantry.length > 0 && (
        <Card>
          <Pressable onPress={() => setShowPantry((v) => !v)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <H>🏠 At home ({pantry.length})</H>
              <Text style={{ color: C.primary, fontWeight: '600' }}>{showPantry ? 'Hide' : 'Show'}</Text>
            </Row>
            <Sub>Water, salt, spices and anything you tap “🏠 Have it” on stay off the list.</Sub>
          </Pressable>
          {showPantry &&
            pantry.map((x) => (
              <Row key={x.key} style={{ paddingVertical: 8, justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: C.text }}>{x.name}</Text>
                  <Sub>{usesLabel(x)}</Sub>
                </View>
                <Button small kind="ghost" title="+ Add to list" onPress={() => setPantry(x, false)} />
              </Row>
            ))}
        </Card>
      )}
    </ScrollView>
  );
}
