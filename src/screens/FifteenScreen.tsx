import React from 'react';
import { ScrollView, Text } from 'react-native';
import { ProgramCard } from '../components/ProgramCard';
import { ProgramHistory } from '../components/ProgramHistory';
import { FifteenLibraryCard } from '../components/FifteenLibraryCard';
import { FifteenAltCard } from '../components/FifteenAltCard';
import { C, Sub } from '../components/ui';

/** "15": your 15-minute workout program. */
export function FifteenScreen() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginBottom: 4 }}>⏱️ 15</Text>
      <Sub style={{ marginBottom: 12 }}>Your 15-minute workout program: today’s session, what you did last time, and how far you are.</Sub>
      <FifteenAltCard />
      <ProgramCard />
      <ProgramHistory />
      <FifteenLibraryCard />
    </ScrollView>
  );
}
