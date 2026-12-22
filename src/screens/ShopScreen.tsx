import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, C, Card, H, Row, s, Sub, Check } from '../components/ui';
import { addDays, prettyDate, today, uid, WEEKDAY_LONG, weekdayOf } from '../calc';
import { isSpice, shopDayFor, ShopItem, shoppingList, unsorted, usesLabel } from '../shopping';
import { getApiKey, sortGroceries } from '../ai';
import { useStore } from '../store';

// Names already sent to the AI this session (so a failure doesn't retry on every render).
const asked = new Set<string>();

export function ShopScreen() {
  const { data, update } = useStore();
  const [day, setDay] = useState(shopDayFor(today()));
  const [extra, setExtra] = useState('');

  const [showPantry, setShowPantry] = useState(false);
  const all = shoppingList(data, day);
  const items = all.filter((x) => !x.pantry);
  const pantry = all.filter((x) => x.pantry);
  const spices = pantry.filter((x) => isSpice(data, x.key, x.name));
  const otherPantry = pantry.filter((x) => !isSpice(data, x.key, x.name));

  // Let the AI sort anything new into spices / pantry / to buy (needs your Claude key; quietly skipped without it).
  const todo = unsorted(data, all).filter((x) => !asked.has(x.key));
  const todoKey = todo.map((x) => x.key).join('|');
  useEffect(() => {
    if (!todoKey) return;
    const names = todo.map((x) => x.name);
    const keys = todo.map((x) => x.key);
    keys.forEach((k) => asked.add(k));
    let cancelled = false;
    (async () => {
      if (!(await getApiKey())) return;
      try {
        const res = await sortGroceries(names);
        if (cancelled) return;
        update((d) => {
          const shopAi = { ...(d.shopAi ?? {}) };
          keys.forEach((k, i) => {
            const kind = res[k] ?? res[names[i].trim().toLowerCase()];
            if (kind) shopAi[k] = kind;
          });
          return { ...d, shopAi };
        });
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todoKey]);
  const setPantry = (x: ShopItem, atHome: boolean) =>
    update((d) => ({ ...d, shopPantry: { ...d.shopPantry, [x.key]: atHome } }));
  const checked = new Set(data.shopChecked[day] ?? []);
  const toBuy = items.filter((x) => !checked.has(x.key));
  const got = items.filter((x) => checked.has(x.key));

  const toggle = (key: string) =>
    update((d) => {
      const cur = d.shopChecked[day] ?? [];
      return {
        ...d,
        shopChecked: { ...d.shopChecked, [day]: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key] },
      };
    });

  const addExtra = () => {
    const name = extra.trim();
    if (!name) return;
    update((d) => ({
      ...d,
      shopExtras: { ...d.shopExtras, [day]: [...(d.shopExtras[day] ?? []), { id: uid(), name }] },
    }));
    setExtra('');
  };

  const removeExtra = (key: string) =>
    update((d) => ({
      ...d,
      shopExtras: { ...d.shopExtras, [day]: (d.shopExtras[day] ?? []).filter((x) => `x:${x.id}` !== key) },
      shopChecked: { ...d.shopChecked, [day]: (d.shopChecked[day] ?? []).filter((k) => k !== key) },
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
        <Pressable onPress={() => setDay(addDays(day, -1))} hitSlop={12}>
          <Text style={{ fontSize: 22, color: C.primary }}>‹</Text>
        </Pressable>
        <Text style={{ fontSize: 18, fontWeight: '700', color: C.text }}>
          {['Today', 'Tomorrow', 'Yesterday'].includes(prettyDate(day)) ? `${prettyDate(day)} · ${WEEKDAY_LONG[weekdayOf(day)]}` : prettyDate(day)}
        </Text>
        <Pressable onPress={() => setDay(addDays(day, 1))} hitSlop={12}>
          <Text style={{ fontSize: 22, color: C.primary }}>›</Text>
        </Pressable>
      </Row>
      <Sub style={{ textAlign: 'center', marginBottom: 12 }}>
        {items.length ? `${got.length} of ${items.length} in the cart` : 'What you need for this day’s meals · moves on to the next day every day'}
      </Sub>

      <Card>
        <H>🛒 To buy ({toBuy.length})</H>
        {toBuy.map(renderItem)}
        {!toBuy.length && (
          <Sub>{items.length ? 'All done — you got everything! 🎉' : `Nothing planned for ${WEEKDAY_LONG[weekdayOf(day)]}. Fill in the Plan tab and your list builds itself.`}</Sub>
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
            <Pressable onPress={() => update((d) => ({ ...d, shopChecked: { ...d.shopChecked, [day]: [] } }))}>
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
            <Sub>
              {spices.length ? `🧂 ${spices.length} spice${spices.length === 1 ? '' : 's'} & seasonings` : ''}
              {spices.length && otherPantry.length ? ' · ' : ''}
              {otherPantry.length ? `${otherPantry.length} other staple${otherPantry.length === 1 ? '' : 's'}` : ''}. These stay off the list; tap “+ Add to list” if you’re running low.
            </Sub>
          </Pressable>
          {showPantry && spices.length > 0 && <Text style={{ fontSize: 14, fontWeight: '700', color: C.sub, marginTop: 10 }}>🧂 Spices & seasonings</Text>}
          {showPantry &&
            spices.map((x) => (
              <Row key={x.key} style={{ paddingVertical: 8, justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: C.text }}>{x.name}</Text>
                  <Sub>{usesLabel(x)}</Sub>
                </View>
                <Button small kind="ghost" title="+ Add to list" onPress={() => setPantry(x, false)} />
              </Row>
            ))}
          {showPantry && otherPantry.length > 0 && <Text style={{ fontSize: 14, fontWeight: '700', color: C.sub, marginTop: 10 }}>🏠 Other staples</Text>}
          {showPantry &&
            otherPantry.map((x) => (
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
