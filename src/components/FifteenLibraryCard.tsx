import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FIFTEEN_VIDEOS } from '../fifteenVideos';
import { ClipView } from './ClipView';
import { C, Card, H, Sub } from './ui';

/** 15 tab: video library of your own clips. Tap one to play it right here (works offline and during a lock). */
export function FifteenLibraryCard() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card>
      <H>📚 Video library</H>
      <Sub style={{ marginBottom: 4 }}>Your clips, saved in the app. They play right here, even offline or while a phone lock is on.</Sub>
      {FIFTEEN_VIDEOS.map((v, i) => (
        <View key={v.name} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
          <Pressable onPress={() => setOpen(open === v.name ? null : v.name)} hitSlop={6}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>{v.name}</Text>
            <Text style={{ color: C.primary, fontSize: 13, fontWeight: '700', marginTop: 2 }}>{open === v.name ? '⏹ Hide' : '▶️ Play'}</Text>
          </Pressable>
          {open === v.name ? (
            <>
              <ClipView data={v.data} aspect={v.aspect} />
              {v.cues.map((c, k) => (
                <Sub key={k} style={{ marginTop: k ? 2 : 8 }}>
                  {k + 1}. {c}
                </Sub>
              ))}
            </>
          ) : null}
        </View>
      ))}
    </Card>
  );
}
