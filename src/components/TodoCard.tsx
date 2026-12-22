import React, { useState } from 'react';
import { Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { addDays, fmtHM, prettyDate, today } from '../calc';
import { useStore } from '../store';
import { TodoDay } from '../types';
import { Button, C, Card, Check, Field, H, Row, Sub } from './ui';

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Today's list (written last night), and tomorrow's list to write and email to yourself. */
export function TodoCard({ date }: { date: string }) {
  const { data, update } = useStore();
  const [text, setText] = useState('');
  const [email, setEmail] = useState(data.todoEmail);
  if (!data.reminders.todo || date !== today()) return null;
  const tomorrow = addDays(date, 1);
  const mine = data.todo[date];
  const next: TodoDay = data.todo[tomorrow] ?? { items: [] };
  const setDay = (d: string, fn: (x: TodoDay) => TodoDay) =>
    update((x) => ({ ...x, todo: { ...x.todo, [d]: fn(x.todo[d] ?? { items: [] }) } }));

  const add = () => {
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return;
    setDay(tomorrow, (x) => ({ ...x, items: [...x.items, ...lines.map((t) => ({ id: newId(), text: t, done: false }))] }));
    setText('');
  };

  const send = async () => {
    const to = (data.todoEmail || email).trim();
    if (!/^\S+@\S+\.\S+$/.test(to)) {
      Alert.alert('Add your email first', 'Type the address the list should go to.');
      return;
    }
    if (!next.items.length) {
      Alert.alert('Nothing on the list yet', 'Add at least one thing for tomorrow.');
      return;
    }
    const subject = `To-do for ${prettyDate(tomorrow)}`;
    const body = next.items.map((i) => `☐ ${i.text}`).join('\n');
    const url = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Couldn’t open Mail', 'Make sure the Mail app is installed and set up (and in Always open if a lock is on).');
      return;
    }
    update((x) => ({ ...x, todoEmail: to, todo: { ...x.todo, [tomorrow]: { ...next, sentAt: Date.now() } } }));
  };

  const sentAt = next.sentAt ? new Date(next.sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  return (
    <Card>
      {mine?.items.length ? (
        <View style={{ marginBottom: 12 }}>
          <H>📝 Today’s to-do</H>
          {mine.items.map((i) => (
            <Pressable
              key={i.id}
              onPress={() => setDay(date, (x) => ({ ...x, items: x.items.map((y) => (y.id === i.id ? { ...y, done: !y.done } : y)) }))}
              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 5 }}
            >
              <Check on={i.done} />
              <Text style={{ flex: 1, fontSize: 15, color: i.done ? C.sub : C.text, textDecorationLine: i.done ? 'line-through' : 'none' }}>{i.text}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <H>📝 Tomorrow’s to-do</H>
      <Sub style={{ marginBottom: 8 }}>
        {next.sentAt ? `✅ Emailed at ${sentAt}. Edit and send again any time.` : `Write it and email it to yourself by ${fmtHM(data.reminders.todoBy)}. It counts on your report card.`}
      </Sub>
      {next.items.map((i) => (
        <Row key={i.id} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
          <Text style={{ flex: 1, fontSize: 15, color: C.text }}>• {i.text}</Text>
          <Pressable hitSlop={10} onPress={() => setDay(tomorrow, (x) => ({ ...x, items: x.items.filter((y) => y.id !== i.id) }))}>
            <Text style={{ color: C.sub, fontSize: 16, paddingHorizontal: 6 }}>✕</Text>
          </Pressable>
        </Row>
      ))}
      <Row style={{ gap: 8, marginTop: 6, alignItems: 'flex-end' }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Add a task (one per line)"
          placeholderTextColor={C.sub}
          multiline
          style={{ flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, fontSize: 15, color: C.text, minHeight: 42 }}
        />
        <Button small title="Add" onPress={add} />
      </Row>
      {!data.todoEmail && (
        <Field
          label="Email it to"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          style={{ marginTop: 10 }}
        />
      )}
      <Button title={next.sentAt ? '📧 Email it again' : '📧 Email it to me'} onPress={send} style={{ marginTop: 10 }} />
      {data.todoEmail ? (
        <Pressable onPress={() => update((x) => ({ ...x, todoEmail: '' }))}>
          <Sub style={{ marginTop: 6, textAlign: 'center' }}>Sends to {data.todoEmail} · change</Sub>
        </Pressable>
      ) : null}
    </Card>
  );
}
