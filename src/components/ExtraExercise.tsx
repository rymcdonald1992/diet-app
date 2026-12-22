import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from 'react-native';
import { estimateExerciseSteps, ScanError } from '../ai';
import { num, uid } from '../calc';
import { useStore } from '../store';
import { Button, C, Row, Sub } from './ui';

/** Exercise done without your watch: describe it, the AI estimates it as steps (on the low side), and it counts toward today's burn. */
export function ExtraExercise({ date }: { date: string }) {
  const { data, update } = useStore();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ name: string; minutes: number; steps: string } | null>(null);
  const list = data.extraSteps[date] ?? [];

  const estimate = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await estimateExerciseSteps(text.trim());
      setDraft({ name: r.name, minutes: r.minutes, steps: String(r.steps) });
    } catch (e) {
      Alert.alert('Couldn’t estimate that', e instanceof ScanError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    if (!draft) return;
    const steps = Math.max(0, Math.round(num(draft.steps)));
    if (!steps) return;
    const item = { id: uid(), text: text.trim(), name: draft.name, minutes: draft.minutes, steps, at: Date.now() };
    update((d) => ({ ...d, extraSteps: { ...d.extraSteps, [date]: [...(d.extraSteps[date] ?? []), item] } }));
    setDraft(null);
    setText('');
    setOpen(false);
  };
  const remove = (id: string) =>
    update((d) => ({ ...d, extraSteps: { ...d.extraSteps, [date]: (d.extraSteps[date] ?? []).filter((x) => x.id !== id) } }));

  return (
    <View style={{ marginTop: 8 }}>
      {list.map((x) => (
        <Row key={x.id} style={{ justifyContent: 'space-between', paddingVertical: 3 }}>
          <Sub style={{ flex: 1 }}>
            🏋️ {x.name} · {x.minutes} min ≈ {x.steps.toLocaleString()} steps (no watch)
          </Sub>
          <Pressable hitSlop={10} onPress={() => remove(x.id)}>
            <Text style={{ color: C.sub, paddingHorizontal: 6 }}>✕</Text>
          </Pressable>
        </Row>
      ))}
      {!open ? (
        <Pressable onPress={() => setOpen(true)} hitSlop={6}>
          <Text style={{ color: C.primary, fontWeight: '600', fontSize: 14, marginTop: 4 }}>+ Exercise without your watch</Text>
        </Pressable>
      ) : draft ? (
        <View style={{ marginTop: 6 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>
            {draft.name} · {draft.minutes} min
          </Text>
          <Row style={{ gap: 8, alignItems: 'center', marginTop: 6 }}>
            <TextInput
              value={draft.steps}
              onChangeText={(v) => setDraft({ ...draft, steps: v })}
              keyboardType="number-pad"
              style={{ flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 8, padding: 8, fontSize: 15, color: C.text }}
            />
            <Text style={{ color: C.sub }}>steps</Text>
          </Row>
          <Sub style={{ marginTop: 4 }}>The AI’s estimate, on the low side. Change it if you like.</Sub>
          <Row style={{ gap: 8, marginTop: 8 }}>
            <Button small title="Add" onPress={save} style={{ flex: 1 }} />
            <Button small kind="ghost" title="Cancel" onPress={() => setDraft(null)} style={{ flex: 1 }} />
          </Row>
        </View>
      ) : (
        <View style={{ marginTop: 6 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="What did you do? e.g. 40 min rowing, moderate"
            placeholderTextColor={C.sub}
            style={{ borderWidth: 1, borderColor: C.line, borderRadius: 8, padding: 8, fontSize: 15, color: C.text }}
          />
          {busy ? (
            <ActivityIndicator style={{ marginTop: 8 }} />
          ) : (
            <Row style={{ gap: 8, marginTop: 8 }}>
              <Button small title="Estimate steps" onPress={estimate} style={{ flex: 1 }} />
              <Button small kind="ghost" title="Cancel" onPress={() => setOpen(false)} style={{ flex: 1 }} />
            </Row>
          )}
        </View>
      )}
    </View>
  );
}
