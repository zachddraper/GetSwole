import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { colors, space } from '../../components/theme';
import { Button, Field, Input, styles } from '../../components/ui';
import { WorkoutItemsEditor } from '../../components/WorkoutItemsEditor';
import { deleteWorkout, duplicateWorkout, getWorkoutDetail, startSession, updateWorkout, type WorkoutDetail } from '../../db/repo';
import { exportWorkout } from '../../db/transfer';
import { askIncludeWeights, sharePack } from '../../lib/files';
import { useData, useDb, useMutate } from '../../lib/useData';

export default function WorkoutEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: detail } = useData((db) => getWorkoutDetail(db, id), id);
  if (!detail) return <View style={styles.screen} />;
  return <WorkoutForm key={detail.workout.id} detail={detail} />;
}

function WorkoutForm({ detail }: { detail: WorkoutDetail }) {
  const id = detail.workout.id;
  const db = useDb();
  const mutate = useMutate();
  const [name, setName] = useState(detail.workout.name);
  const [notes, setNotes] = useState(detail.workout.notes);

  const saveMeta = () => mutate((db) => updateWorkout(db, id, { name: name.trim() || 'Untitled workout', notes }));

  const header = (
    <View>
      <Field label="Name">
        <Input value={name} onChangeText={setName} onEndEditing={saveMeta} placeholder="e.g. Upper body" selectTextOnFocus />
      </Field>
      <Field label="Notes">
        <Input value={notes} onChangeText={setNotes} onEndEditing={saveMeta} multiline placeholder="Optional" />
      </Field>
      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.muted, marginBottom: space.sm }}>
        EXERCISES · hold ≡ to drag, tap 🔗 to group
      </Text>
    </View>
  );

  const footer = (
    <View style={{ marginTop: space.md, gap: space.sm }}>
      <Button title="Add exercise" icon="add" kind="secondary" onPress={() => router.push(`/pick-exercise?mode=add&workoutId=${id}`)} />
      <Button
        title="Start this workout"
        icon="play"
        onPress={async () => {
          await saveMeta();
          const s = await mutate((db) => startSession(db, id));
          router.push(`/session/${s.id}`);
        }}
      />
      <Button
        title="Share workout"
        icon="share-outline"
        kind="ghost"
        onPress={() =>
          askIncludeWeights(async (w) => {
            await saveMeta();
            await sharePack(await exportWorkout(db, id, w), name);
          })
        }
      />
      <Button
        title="Duplicate"
        icon="copy-outline"
        kind="ghost"
        onPress={async () => {
          const copy = await mutate((db) => duplicateWorkout(db, id));
          if (copy) router.replace(`/workout/${copy.id}`);
        }}
      />
      <Button
        title="Delete workout"
        icon="trash-outline"
        kind="danger"
        onPress={() =>
          Alert.alert(`Delete "${detail.workout.name}"?`, 'Days that use it become rest days. History is kept.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                await mutate((db) => deleteWorkout(db, id));
                router.back();
              },
            },
          ])
        }
      />
    </View>
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: name || 'Workout' }} />
      <WorkoutItemsEditor detail={detail} header={header} footer={footer} />
    </View>
  );
}
