import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { addCategory, allCategories, BUDGET_CARDS } from '../budget';
import { torontoNow } from '../budgetLock';
import { uid } from '../calc';
import { useStore } from '../store';
import { BudgetAccount, BudgetCard, BudgetScope } from '../types';
import { Button, C, s, Segmented, Sub } from './ui';

/** Add an account: a name you'll recognise (e.g. "Amex Cobalt") and which app it's in. */
export function AccountForm({ onDone }: { onDone?: (a: BudgetAccount) => void }) {
  const { update } = useStore();
  const [name, setName] = useState('');
  const [card, setCard] = useState<BudgetCard>('Amex');
  const [kind, setKind] = useState<'credit' | 'bank'>('credit');
  const [scope, setScope] = useState<BudgetScope | 'ask'>('ask');
  const add = () => {
    const a: BudgetAccount = { id: uid(), name: name.trim(), card, kind, added: torontoNow().ymd, ...(scope !== 'ask' ? { scope } : {}) };
    update((d) => ({ ...d, budget_accounts: [...d.budget_accounts, a] }));
    setName('');
    onDone?.(a);
  };
  return (
    <View>
      <View style={s.inputWrap}>
        <TextInput value={name} onChangeText={setName} placeholder="Account name, e.g. Amex Cobalt" placeholderTextColor={C.sub} style={s.input} returnKeyType="done" onSubmitEditing={() => name.trim() && add()} />
      </View>
      <View style={{ marginTop: 8 }}>
        <Segmented options={BUDGET_CARDS.map((c) => ({ value: c, label: c }))} value={card} onChange={setCard} />
      </View>
      <View style={{ marginTop: 8 }}>
        <Segmented
          options={[
            { value: 'credit' as const, label: 'Credit card' },
            { value: 'bank' as const, label: 'Bank account' },
          ]}
          value={kind}
          onChange={setKind}
        />
      </View>
      <View style={{ marginTop: 8 }}>
        <Segmented
          options={[
            { value: 'ask' as const, label: 'Ask each time' },
            { value: 'personal' as const, label: 'Personal' },
            { value: 'business' as const, label: 'Business' },
          ]}
          value={scope}
          onChange={setScope}
        />
      </View>
      <Button title="+ Add account" onPress={add} disabled={!name.trim()} style={{ marginTop: 8 }} />
    </View>
  );
}

/** Pick a category (or make a new one). */
export function CategoryPicker({ visible, title, current, onPick, onClose }: { visible: boolean; title: string; current?: string; onPick: (c: string) => void; onClose: () => void }) {
  const { data, update } = useStore();
  const [adding, setAdding] = useState('');
  const cats = allCategories(data.budget_settings);
  const addNew = () => {
    const c = adding.trim().slice(0, 40);
    if (!c) return;
    if (!cats.some((x) => x.toLowerCase() === c.toLowerCase())) update((d) => addCategory(d, c));
    setAdding('');
    onPick(cats.find((x) => x.toLowerCase() === c.toLowerCase()) ?? c);
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 24 }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: C.card, borderRadius: 14, paddingVertical: 8, maxHeight: '85%' }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: C.text, paddingHorizontal: 16, paddingVertical: 8 }} numberOfLines={1}>
            {title}
          </Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            {cats.map((c) => (
              <Pressable key={c} onPress={() => onPick(c)} style={{ paddingHorizontal: 16, paddingVertical: 11, backgroundColor: c === current ? C.primarySoft : 'transparent' }}>
                <Text style={{ fontSize: 16, color: c === current ? C.primary : C.text, fontWeight: c === current ? '700' : '400' }}>{c}</Text>
              </Pressable>
            ))}
            <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={[s.inputWrap, { flex: 1 }]}>
                <TextInput value={adding} onChangeText={setAdding} placeholder="New category" placeholderTextColor={C.sub} style={s.input} returnKeyType="done" onSubmitEditing={addNew} />
              </View>
              <Button small title="Add" onPress={addNew} disabled={!adding.trim()} />
            </View>
            <Sub style={{ paddingHorizontal: 16, paddingBottom: 6 }}>“Business income” and “Personal income” are money coming in; “Payment” is payments to a card or between your own accounts. Neither counts as spending.</Sub>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Personal | Business pills. Unset shows both outlined, so it's clear one still has to be picked. */
export function ScopeChips({ value, onChange, mixed }: { value?: BudgetScope; onChange: (s: BudgetScope) => void; mixed?: boolean }) {
  const pill = (sc: BudgetScope, label: string) => {
    const on = !mixed && value === sc;
    const color = sc === 'business' ? '#7C3AED' : '#2563EB';
    return (
      <Pressable
        key={sc}
        onPress={() => onChange(sc)}
        hitSlop={4}
        style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1.5, borderColor: on ? color : value || mixed ? C.line : '#F59E0B', backgroundColor: on ? color : 'transparent' }}
      >
        <Text style={{ fontSize: 12, fontWeight: '700', color: on ? '#fff' : C.sub }}>{label}</Text>
      </Pressable>
    );
  };
  return <View style={{ flexDirection: 'row', gap: 6 }}>{[pill('personal', 'Personal'), pill('business', 'Business')]}</View>;
}
