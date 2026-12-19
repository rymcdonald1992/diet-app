import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { perServing, steps } from '../recipes';
import { SavedFood } from '../types';
import { Button, C, Card, H, Row, Sub } from './ui';

type Props = {
  food: SavedFood | null;
  onClose: () => void;
  /** e.g. "✓ Mark eaten" on the Today tab */
  actionLabel?: string;
  onAction?: () => void;
  onEdit?: () => void;
};

/** Read-only recipe card: ingredients and step-by-step instructions. */
export function RecipeView({ food, onClose, actionLabel, onAction, onEdit }: Props) {
  const r = food?.recipe;
  return (
    <Modal visible={!!r} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {food && r && (
        <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
          <Row style={{ justifyContent: 'space-between', padding: 16, paddingBottom: 4 }}>
            <Text style={{ fontSize: 13, color: C.sub, fontWeight: '600' }}>🍳 RECIPE</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={{ color: C.primary, fontSize: 16, fontWeight: '600' }}>Done</Text>
            </Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 32 }}>
            <Text style={{ fontSize: 26, fontWeight: '800', color: C.text }}>{food.name}</Text>
            {(() => {
              const m = perServing(r);
              return (
                <Sub style={{ marginTop: 4, marginBottom: 12 }}>
                  Makes {r.servings} serving{r.servings === 1 ? '' : 's'} · per serving {m.calories} cal · P {m.protein}g · C {m.carbs}g · F{' '}
                  {m.fat}g
                </Sub>
              );
            })()}
            {onAction && actionLabel ? <Button title={actionLabel} onPress={onAction} style={{ marginBottom: 12 }} /> : null}

            <Card>
              <H>Ingredients</H>
              {!r.ingredients.length && <Sub>No ingredients added.</Sub>}
              {r.ingredients.map((i) => (
                <Row key={i.id} style={{ paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.line, gap: 10 }}>
                  <Text style={{ color: C.primary, fontSize: 16 }}>•</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, color: C.text }}>{i.name}</Text>
                    <Sub>{i.amount}</Sub>
                  </View>
                  <Text style={{ color: C.sub }}>{Math.round(i.calories)} cal</Text>
                </Row>
              ))}
            </Card>

            <Card>
              <H>Instructions</H>
              {!steps(r).length && <Sub>No instructions added.</Sub>}
              {steps(r).map((st, k) => (
                <Row key={k} style={{ alignItems: 'flex-start', gap: 12, paddingVertical: 7 }}>
                  <View
                    style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: C.primary, fontWeight: '700' }}>{k + 1}</Text>
                  </View>
                  <Text style={{ flex: 1, fontSize: 16, color: C.text, lineHeight: 23 }}>{st}</Text>
                </Row>
              ))}
            </Card>
            {onEdit && <Button kind="ghost" title="Edit recipe" onPress={onEdit} />}
          </ScrollView>
        </SafeAreaView>
      )}
    </Modal>
  );
}
