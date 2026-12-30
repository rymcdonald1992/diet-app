import React from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { playVideo } from '../components/VideoPlayer';
import { ProgramCard } from '../components/ProgramCard';
import { ProgramHistory } from '../components/ProgramHistory';
import { LibraryCard } from '../components/LibraryCard';
import { C, Sub } from '../components/ui';
import { FOREARMS_TECHNIQUE_URL } from '../forearms';

/** Forearms: the 8-week forearm program, 3 sessions a week. */
export function ForearmsScreen() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginBottom: 4 }}>🦾 Forearms</Text>
      <Sub style={{ marginBottom: 4 }}>8 weeks, 3 sessions a week (Tuesday, Thursday, Sunday). Tap ▶️ for how each exercise is done.</Sub>
      <Pressable onPress={() => playVideo(FOREARMS_TECHNIQUE_URL, 'Forearm technique overview')} hitSlop={6} style={{ alignSelf: 'flex-start', marginBottom: 12 }}>
        <Text style={{ color: C.primary, fontSize: 14, fontWeight: '700' }}>▶️ Technique overview</Text>
      </Pressable>
      <ProgramCard slot="forearms" />
      <ProgramHistory slot="forearms" />
      <LibraryCard />
    </ScrollView>
  );
}
