import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import type { ResolvedItem } from '../lib/types';
import { colors, radius, space } from './theme';
import { Button, Field, Input, NumberInput } from './ui';

export interface ItemPatch {
  sets: number | null;
  reps: number | null;
  seconds: number | null;
  distance: number | null;
  rest_seconds: number | null;
  notes: string;
}

/** Popup to configure one exercise within a workout (overrides the exercise's defaults). */
export function ItemConfigModal({
  item,
  onSave,
  onClose,
  onEditExercise,
}: {
  item: ResolvedItem | null;
  onSave: (patch: ItemPatch) => void;
  onClose: () => void;
  onEditExercise: () => void;
}) {
  if (!item) return null;
  return <ItemConfigBody key={item.item.id} item={item} onSave={onSave} onClose={onClose} onEditExercise={onEditExercise} />;
}

function ItemConfigBody({
  item,
  onSave,
  onClose,
  onEditExercise,
}: {
  item: ResolvedItem;
  onSave: (patch: ItemPatch) => void;
  onClose: () => void;
  onEditExercise: () => void;
}) {
  const [p, setP] = useState<ItemPatch>({
    sets: item.sets,
    reps: item.reps,
    seconds: item.seconds,
    distance: item.distance,
    rest_seconds: item.rest_seconds,
    notes: item.item.notes,
  });
  const t = item.exercise.tracking;
  const ex = item.exercise;

  const save = () => {
    // Store only values that differ from the exercise defaults, so editing the exercise still flows through.
    onSave({
      sets: p.sets === ex.default_sets ? null : p.sets,
      reps: p.reps === ex.default_reps ? null : p.reps,
      seconds: p.seconds === ex.default_seconds ? null : p.seconds,
      distance: p.distance === ex.default_distance ? null : p.distance,
      rest_seconds: p.rest_seconds === ex.rest_seconds ? null : p.rest_seconds,
      notes: p.notes,
    });
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: space.lg }} onPress={onClose}>
          <Pressable style={{ backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, maxHeight: '90%' }} onPress={() => {}}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={{ fontSize: 20, fontWeight: '800', marginBottom: 4 }}>{ex.name}</Text>
              <Text style={{ color: colors.muted, marginBottom: space.lg }}>Settings for this workout only.</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
                <Field label="Sets">
                  <NumberInput value={p.sets} onChange={(sets) => setP({ ...p, sets: Math.max(1, sets ?? 1) })} style={{ width: 70 }} />
                </Field>
                {(t === 'weight_reps' || t === 'reps') && (
                  <Field label="Reps">
                    <NumberInput value={p.reps} onChange={(reps) => setP({ ...p, reps })} style={{ width: 70 }} />
                  </Field>
                )}
                {t === 'time' && (
                  <Field label="Seconds">
                    <NumberInput value={p.seconds} onChange={(seconds) => setP({ ...p, seconds })} style={{ width: 80 }} />
                  </Field>
                )}
                {t === 'distance' && (
                  <Field label={`Distance (${ex.distance_unit})`}>
                    <NumberInput decimal value={p.distance} onChange={(distance) => setP({ ...p, distance })} style={{ width: 80 }} />
                  </Field>
                )}
                <Field label="Rest (sec)">
                  <NumberInput value={p.rest_seconds} onChange={(rest_seconds) => setP({ ...p, rest_seconds })} placeholder="—" style={{ width: 80 }} />
                </Field>
              </View>
              <Field label="Notes for this workout">
                <Input multiline value={p.notes} onChangeText={(notes) => setP({ ...p, notes })} style={{ minHeight: 60, textAlignVertical: 'top' }} />
              </Field>
              <Button title="Save" onPress={save} style={{ marginBottom: space.sm }} />
              <Button
                title="Edit exercise (all workouts)"
                kind="ghost"
                onPress={() => {
                  onClose();
                  onEditExercise();
                }}
              />
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
