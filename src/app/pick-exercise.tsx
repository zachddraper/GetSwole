import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { colors, space } from '../components/theme';
import { Button, Empty, Input, ListRow, styles } from '../components/ui';
import { addItem, createExercise, listExercises, swapItemExercise } from '../db/repo';
import { TRACKING_LABELS } from '../lib/types';
import { useData, useMutate } from '../lib/useData';

/** Modal: choose an exercise to add to a workout, or to swap into an existing item. */
export default function PickExercise() {
  const { workoutId, itemId, mode } = useLocalSearchParams<{ workoutId: string; itemId?: string; mode: 'add' | 'swap' }>();
  const [q, setQ] = useState('');
  const mutate = useMutate();
  const { data } = useData((db) => listExercises(db));

  const choose = async (exerciseId: string) => {
    if (mode === 'swap' && itemId) await mutate((db) => swapItemExercise(db, itemId, exerciseId));
    else await mutate((db) => addItem(db, workoutId, exerciseId));
    router.back();
  };

  const createAndChoose = async () => {
    const e = await mutate((db) => createExercise(db, { name: q.trim() || 'New exercise' }, { draft: true }));
    await choose(e.id);
    router.push(`/exercise/${e.id}`);
  };

  const needle = q.trim().toLowerCase();
  const list = (data ?? []).filter((e) => !needle || e.name.toLowerCase().includes(needle) || e.category.toLowerCase().includes(needle));

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: mode === 'swap' ? 'Swap exercise' : 'Add exercise',
          headerLeft: () => <Button title="Cancel" kind="ghost" onPress={() => router.back()} />,
        }}
      />
      <View style={{ padding: space.lg, paddingBottom: space.sm }}>
        <Input placeholder="Search or type a new name" value={q} onChangeText={setQ} autoFocus clearButtonMode="while-editing" />
      </View>
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          q.trim() && !list.some((e) => e.name.toLowerCase() === needle) ? (
            <ListRow
              title={`Create "${q.trim()}"`}
              subtitle="New exercise, configure it next"
              left={<Ionicons name="add-circle" size={24} color={colors.accent} />}
              onPress={createAndChoose}
            />
          ) : undefined
        }
        ListEmptyComponent={!q.trim() ? <Empty icon="body-outline" title="No exercises yet" body="Type a name above to create one." /> : undefined}
        renderItem={({ item }) => (
          <ListRow
            title={item.name}
            subtitle={[item.category, TRACKING_LABELS[item.tracking]].filter(Boolean).join(' · ')}
            onPress={() => choose(item.id)}
            right={<Ionicons name={mode === 'swap' ? 'swap-horizontal' : 'add'} size={22} color={colors.accent} />}
          />
        )}
      />
    </View>
  );
}
