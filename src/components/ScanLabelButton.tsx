import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { pickRecipePhoto, scanLabel, ScannedLabel } from '../ai';
import { Button, C, Row, Sub } from './ui';

/** "📷 Scan nutrition label": photo of a Nutrition Facts label → name, serving and macros. */
export function ScanLabelButton({ onResult }: { onResult: (l: ScannedLabel) => void }) {
  const [busy, setBusy] = useState(false);

  const run = async (source: 'camera' | 'library') => {
    try {
      const photo = await pickRecipePhoto(source);
      if (!photo) return;
      setBusy(true);
      const l = await scanLabel(photo);
      onResult(l);
      Alert.alert(
        'Label read',
        `${l.serving || '1 serving'}: ${l.calories} cal · P ${l.protein}g · C ${l.carbs}g · F ${l.fat}g.` +
          (l.name ? '' : ' Type in a name for it.') +
          ' Check the numbers match the label, then save.',
      );
    } catch (e) {
      Alert.alert('Scan failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (busy)
    return (
      <Row style={{ gap: 10, paddingVertical: 10, marginBottom: 8 }}>
        <ActivityIndicator color={C.primary} />
        <Text style={{ color: C.text, fontSize: 15 }}>Reading label…</Text>
      </Row>
    );
  return (
    <View style={{ marginBottom: 12 }}>
      <Button
        kind="ghost"
        title="📷 Scan nutrition label"
        onPress={() =>
          Alert.alert('Scan nutrition label', 'Take a close-up photo of the Nutrition Facts, or pick one.', [
            { text: 'Take photo', onPress: () => run('camera') },
            { text: 'Choose photo', onPress: () => run('library') },
            { text: 'Cancel', style: 'cancel' },
          ])
        }
      />
      <Sub style={{ marginTop: 4 }}>AI reads the label and fills in the numbers below.</Sub>
    </View>
  );
}
