import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { pickRecipePhoto, scanLabel, ScannedLabel } from '../ai';
import { Button, C, Row, Sub } from './ui';

/** "📷 Scan nutrition label": photo of a label, or a screenshot of nutrition numbers → name, serving and macros. */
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
          ' Check the numbers match, then save.',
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
          Alert.alert('Scan nutrition label', 'Take a close-up photo of the Nutrition Facts, or pick a photo or screenshot that shows the calories and macros (e.g. a nutrition table from a chat or website).', [
            { text: 'Take photo', onPress: () => run('camera') },
            { text: 'Choose photo or screenshot', onPress: () => run('library') },
            { text: 'Cancel', style: 'cancel' },
          ])
        }
      />
      <Sub style={{ marginTop: 4 }}>AI reads a label or a screenshot of nutrition numbers and fills them in below.</Sub>
    </View>
  );
}
