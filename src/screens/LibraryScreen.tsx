import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { playVideo } from '../components/VideoPlayer';
import { Card, C, H, s, Sub } from '../components/ui';
import { FOREARMS_TECHNIQUE_URL } from '../forearms';
import { slotView } from '../program';
import { useStore } from '../store';
import { AppData, Program } from '../types';

type Entry = { name: string; url?: string; where: string[] };

/** Every exercise in a program, once each, in the order they first come up, with the sessions it's in. */
function entries(p: Program | undefined): Entry[] {
  const out = new Map<string, Entry>();
  for (const d of p?.days ?? []) {
    for (const e of d.exercises) {
      const k = e.name.trim().toLowerCase();
      if (!k) continue;
      const cur = out.get(k) ?? { name: e.name.trim(), where: [] };
      if (e.url && !cur.url) cur.url = e.url;
      const label = `Day ${d.day}${d.title ? ` · ${d.title}` : ''}`;
      if (!cur.where.includes(label)) cur.where.push(label);
      out.set(k, cur);
    }
  }
  return [...out.values()];
}

const search = (name: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} exercise form`)}`;

function sections(data: AppData): { title: string; extra?: Entry[]; list: Entry[] }[] {
  const fa = slotView(data, 'forearms').program;
  return [
    {
      title: '🦾 Forearms',
      extra: [
        { name: 'Technique overview (start here)', url: FOREARMS_TECHNIQUE_URL, where: [] },
        { name: 'Behind-the-back barbell wrist curl (option)', url: 'https://www.youtube.com/watch?v=sVLVLcsfWSo', where: ['Day 2 · Hypertrophy'] },
      ],
      list: entries(fa),
    },
    { title: `⏱️ ${data.program?.name ?? '15'}`, list: entries(data.program) },
  ].filter((x) => x.list.length);
}

/** Library: a how-to video for every exercise in your programs. */
export function LibraryScreen() {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const match = (e: Entry) => !q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase());
  const all = sections(data);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginBottom: 4 }}>📚 Library</Text>
      <Sub style={{ marginBottom: 10 }}>How to do every exercise in your programs. Tap one to watch it right here, even while a phone lock is on.</Sub>
      <View style={[s.inputWrap, { marginBottom: 12 }]}>
        <TextInput value={q} onChangeText={setQ} placeholder="Search exercises" placeholderTextColor={C.sub} style={s.input} autoCorrect={false} />
      </View>
      {all.map((sec) => {
        const list = [...(sec.extra ?? []), ...sec.list].filter(match);
        if (!list.length) return null;
        return (
          <Card key={sec.title}>
            <H>{sec.title}</H>
            {list.map((e, i) => (
              <Pressable
                key={e.name}
                onPress={() => playVideo(e.url ?? search(e.name), e.name)}
                style={({ pressed }) => ({ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.6 : 1 })}
              >
                <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>{e.name}</Text>
                {e.where.length ? <Sub>{e.where.join(', ')}</Sub> : null}
                <Text style={{ color: C.primary, fontSize: 13, fontWeight: '700', marginTop: 2 }}>{e.url ? '▶️ Watch video' : '🔎 Find a video on YouTube'}</Text>
              </Pressable>
            ))}
          </Card>
        );
      })}
    </ScrollView>
  );
}
