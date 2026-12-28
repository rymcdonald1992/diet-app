import React, { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { NON_SPEND, addCategory, allCategories, budgetsFor, budgetsKey, deleteCategory, FIXED_CATEGORIES, fmtMoney, moveCategory, renameCategory, SCOPE_LABEL } from '../budget';
import { BudgetScope } from '../types';
import { useStore } from '../store';
import { Button, C, Card, H, Row, s, Segmented, Sub } from './ui';

/** Add, rename, reorder and delete categories, and set each one's monthly budget. */
export function BudgetCategories() {
  const { data, update } = useStore();
  const [adding, setAdding] = useState('');
  const [scope, setScope] = useState<BudgetScope>('personal');
  const budgets = budgetsFor(data.budget_settings, scope);
  const cats = allCategories(data.budget_settings);
  const counts: Record<string, number> = {};
  for (const t of data.budget_transactions) counts[t.category] = (counts[t.category] ?? 0) + 1;
  const ruleCounts: Record<string, number> = {};
  for (const r of data.budget_rules) ruleCounts[r.category] = (ruleCounts[r.category] ?? 0) + 1;
  const editableCount = cats.filter((c) => !NON_SPEND.includes(c)).length;
  const add = () => {
    update((d) => addCategory(d, adding));
    setAdding('');
  };
  return (
    <>
      <Card>
        <H>🗂️ Categories</H>
        <Sub style={{ marginBottom: 6 }}>
          Rename one and its transactions, rules and budget follow. Delete one and its transactions move to Other. “Other”, “Business income”, “Personal income” and “Payment” always stay.
        </Sub>
        <View style={{ marginBottom: 6 }}>
          <Segmented
            options={[
              { value: 'personal' as const, label: '🏠 Personal budgets' },
              { value: 'business' as const, label: '💼 Business budgets' },
            ]}
            value={scope}
            onChange={setScope}
          />
        </View>
        {cats.map((c, i) => (
          <CategoryEditRow
            key={`${scope}:${c}:${budgets[c] ?? 0}`}
            cat={c}
            count={counts[c] ?? 0}
            rules={ruleCounts[c] ?? 0}
            budget={budgets[c] ?? 0}
            scope={scope}
            first={i === 0}
            last={i >= editableCount - 1}
          />
        ))}
      </Card>
      <Card>
        <H>+ New category</H>
        <Row style={{ gap: 8, marginTop: 4 }}>
          <View style={[s.inputWrap, { flex: 1 }]}>
            <TextInput value={adding} onChangeText={setAdding} placeholder="e.g. Kids, Gifts, Business" placeholderTextColor={C.sub} style={s.input} returnKeyType="done" onSubmitEditing={() => adding.trim() && add()} />
          </View>
          <Button small title="Add" onPress={add} disabled={!adding.trim() || cats.some((x) => x.toLowerCase() === adding.trim().toLowerCase())} />
        </Row>
      </Card>
    </>
  );
}

function CategoryEditRow({ cat, count, rules, budget, first, last, scope }: { cat: string; count: number; rules: number; budget: number; first: boolean; last: boolean; scope: BudgetScope }) {
  const { data, update } = useStore();
  const fixed = FIXED_CATEGORIES.includes(cat);
  const [name, setName] = useState(cat);
  const [amount, setAmount] = useState(budget ? String(budget) : '');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);
  const taken = allCategories(data.budget_settings).some((x) => x !== cat && x.toLowerCase() === name.trim().toLowerCase());
  const rename = () => {
    if (!name.trim() || taken) return setName(cat);
    if (name.trim() !== cat) update((d) => renameCategory(d, cat, name));
  };
  const saveBudget = () => {
    const v = Math.max(0, Math.round((parseFloat(amount.replace(/[^0-9.]/g, '')) || 0) * 100) / 100);
    update((d) => ({ ...d, budget_settings: { ...d.budget_settings, [budgetsKey(scope)]: { ...budgetsFor(d.budget_settings, scope), [cat]: v } } }));
  };
  const arrow = (label: string, onPress: () => void, off: boolean) => (
    <Pressable onPress={onPress} disabled={off} hitSlop={6} style={{ paddingHorizontal: 6, opacity: off ? 0.25 : 1 }}>
      <Text style={{ fontSize: 16, color: C.primary }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
      <Row style={{ gap: 6 }}>
        {fixed ? (
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: C.text }}>
            {cat} <Text style={{ color: C.sub, fontWeight: '400', fontSize: 13 }}>· built in</Text>
          </Text>
        ) : (
          <View style={[s.inputWrap, { flex: 1, borderColor: taken ? C.danger : C.line }]}>
            <TextInput value={name} onChangeText={setName} onEndEditing={rename} onSubmitEditing={rename} returnKeyType="done" style={s.input} />
          </View>
        )}
        {!NON_SPEND.includes(cat) ? (
          <>
            {arrow('▲', () => update((d) => moveCategory(d, cat, -1)), first)}
            {arrow('▼', () => update((d) => moveCategory(d, cat, 1)), last)}
          </>
        ) : null}
      </Row>
      {taken ? <Text style={{ fontSize: 12, color: C.danger, marginTop: 2 }}>There’s already a category called that.</Text> : null}
      <Row style={{ justifyContent: 'space-between', marginTop: 6, gap: 8 }}>
        <Sub style={{ flex: 1 }}>
          {count} transaction{count === 1 ? '' : 's'}
          {rules ? ` · ${rules} rule${rules === 1 ? '' : 's'}` : ''}
          {NON_SPEND.includes(cat) ? ' · not counted as spending' : budget ? ` · ${fmtMoney(budget)}/month ${SCOPE_LABEL[scope].toLowerCase()}` : ''}
        </Sub>
        {!NON_SPEND.includes(cat) ? (
          <View style={[s.inputWrap, { width: 110 }]}>
            <Text style={s.suffix}>$</Text>
            <TextInput value={amount} onChangeText={setAmount} onEndEditing={saveBudget} onSubmitEditing={saveBudget} keyboardType="decimal-pad" returnKeyType="done" placeholder="Budget" placeholderTextColor={C.sub} style={s.input} />
          </View>
        ) : null}
      </Row>
      {!fixed ? (
        <Pressable
          onPress={() => (confirm ? update((d) => deleteCategory(d, cat)) : setConfirm(true))}
          hitSlop={6}
          style={{ alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: confirm ? C.danger : 'transparent' }}
        >
          <Text style={{ fontSize: 13, color: confirm ? '#fff' : C.danger, fontWeight: '600' }}>
            {confirm ? `Tap again: delete, moving ${count} to Other` : 'Delete'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
