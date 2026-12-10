import { showAlert } from '../../components/Dialog';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { colors, space } from '../../components/theme';
import { Button, Field, Input, styles } from '../../components/ui';
import { TagEditor } from '../../components/TagEditor';
import { WorkoutItemsEditor } from '../../components/WorkoutItemsEditor';
import { allWorkoutTags, deleteWorkout, duplicateWorkout, getWorkoutDetail, listWorkouts, saveDraft, startSession, updateWorkout, type WorkoutDetail } from '../../db/repo';
import { exportWorkout } from '../../db/transfer';
import { askIncludeWeights, sharePack } from '../../lib/files';
import { useData, useDb, useMutate } from '../../lib/useData';
import { useDraftGuard } from '../../lib/useDraftGuard';

export default function WorkoutEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useData(async (db) => ({ detail: await getWorkoutDetail(db, id), tags: allWorkoutTags(await listWorkouts(db)) }), id);
  if (!data?.detail) return <View style={styles.screen} />;
  return <WorkoutForm key={data.detail.workout.id} detail={data.detail} allTags={data.tags} />;
}

function WorkoutForm({ detail, allTags }: { detail: WorkoutDetail; allTags: string[] }) {
  const id = detail.workout.id;
  const db = useDb();
  const mutate = useMutate();
  const [name, setName] = useState(detail.workout.name);
  const [notes, setNotes] = useState(detail.workout.notes);
  const [tags, setTags] = useState(detail.workout.tags);

  const isDraft = !!detail.workout.draft;
  const { markSaved } = useDraftGuard('workout', id, isDraft);

  const saveMeta = () => mutate((db) => updateWorkout(db, id, { name: name.trim() || 'Untitled workout', notes, tags }));
  const changeTags = (next: string[]) => {
    setTags(next);
    mutate((db) => updateWorkout(db, id, { tags: next }));
  };

  const save = async () => {
    await saveMeta();
    if (isDraft) await mutate((db) => saveDraft(db, 'workout', id));
    markSaved();
    router.back();
  };

  const header = (
    <View>
      <Field label="Name">
        <Input value={name} onChangeText={setName} onEndEditing={saveMeta} placeholder="e.g. Upper body" selectTextOnFocus autoFocus={isDraft} />
      </Field>
      <Field label="Tags">
        <TagEditor tags={tags} suggestions={allTags} onChange={changeTags} />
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
      <Button title="Save" icon="checkmark" onPress={save} />
      {!isDraft && (
        <>
          <Button
            title="Start this workout"
            icon="play"
            kind="secondary"
            onPress={async () => {
              await saveMeta();
              const s = await mutate((db) => startSession(db, id));
              router.push(`/session/${s.id}`);
            }}
          />
          <Button
            title="Duplicate workout"
            icon="copy-outline"
            kind="ghost"
            onPress={async () => {
              await saveMeta();
              const copy = await mutate((db) => duplicateWorkout(db, id));
              if (copy) router.replace(`/workout/${copy.id}`);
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
            title="Delete workout"
            icon="trash-outline"
            kind="danger"
            onPress={() =>
              showAlert(`Delete "${detail.workout.name}"?`, 'Days that use it become rest days. History is kept.', [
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
        </>
      )}
    </View>
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: isDraft ? 'New workout' : name || 'Workout',
          headerLeft: isDraft ? () => <Button title="Cancel" kind="ghost" onPress={() => router.back()} /> : undefined,
        }}
      />
      <WorkoutItemsEditor detail={detail} header={header} footer={footer} />
    </View>
  );
}
