import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiKey, setApiKey } from '../ai';
import { BudgetLockState, torontoNow } from '../budgetLock';
import { useStore } from '../store';
import { AccountForm } from './BudgetBits';
import { BudgetUpload } from './BudgetUpload';
import { Button, C, Card, s, Sub } from './ui';

/** Covers the whole app while the budget upload is overdue: just the reason and the upload buttons. */
export function BudgetLockScreen({ state, onRide }: { state: BudgetLockState; onRide?: () => void }) {
  const { data } = useStore();
  const insets = useSafeAreaInsets();
  // Without an API key the upload can't work, so offer to add one here rather than lock you out for good.
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  useEffect(() => {
    getApiKey()
      .then((k) => setHasKey(!!k))
      .catch(() => setHasKey(false));
  }, []);
  const done = data.budget_uploads[torontoNow().ymd]?.accounts ?? [];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 40, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Text style={{ fontSize: 48, textAlign: 'center' }}>🔒</Text>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, textAlign: 'center', marginTop: 8 }}>Budget upload due</Text>
      <Text style={{ fontSize: 16, color: C.danger, textAlign: 'center', marginTop: 8, marginBottom: 20, fontWeight: '600' }}>{state.reason}</Text>
      {data.budget_accounts.length ? (
        data.budget_accounts.map((a) => (
          <Card key={a.id}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: C.text, marginBottom: 8 }}>
              {done.includes(a.id) ? '✅ ' : ''}
              {a.name} <Text style={{ color: C.sub, fontWeight: '400' }}>· {a.card}</Text>
            </Text>
            <BudgetUpload account={a} big />
          </Card>
        ))
      ) : (
        <Card>
          <Text style={{ fontSize: 15, fontWeight: '700', color: C.text, marginBottom: 6 }}>Add an account to upload to</Text>
          <AccountForm />
        </Card>
      )}
      <Sub style={{ textAlign: 'center' }}>Screenshot the transaction list in each account’s app, then upload it here.</Sub>
      {hasKey === false && (
        <Card style={{ marginTop: 12 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: C.text, marginBottom: 6 }}>Claude API key needed</Text>
          <View style={s.inputWrap}>
            <TextInput value={key} onChangeText={setKey} placeholder="sk-ant-…" placeholderTextColor={C.sub} autoCapitalize="none" autoCorrect={false} secureTextEntry style={s.input} />
          </View>
          <Button title="Save key" disabled={!key.trim()} onPress={() => setApiKey(key.trim()).then(() => setHasKey(true))} style={{ marginTop: 8 }} />
        </Card>
      )}
      {onRide ? <Button kind="ghost" title="🚴 Go to Bike (the only tab open during this lock)" onPress={onRide} style={{ marginTop: 20 }} /> : null}
    </ScrollView>
  );
}
