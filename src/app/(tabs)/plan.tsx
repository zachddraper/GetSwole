import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { space } from '../../components/theme';
import { Button, Empty, Input, ListRow, Segmented, styles } from '../../components/ui';
import { createExercise, createRoutine, createWorkout, getSettings, listExercises, listRoutines, listWorkouts } from '../../db/repo';
import { TRACKING_LABELS } from '../../lib/types';
import { useData, useMutate } from '../../lib/useData';

type Tab = 'routines' | 'workouts' | 'exercises';

export default function PlanScreen() {
  const [tab, setTab] = useState<Tab>('routines');
  const [q, setQ] = useState('');
  const mutate = useMutate();
  const { data } = useData(async (db) => ({
    routines: await listRoutines(db),
    workouts: await listWorkouts(db),
    exercises: await listExercises(db),
    settings: await getSettings(db),
  }));

  const create = async () => {
    if (tab === 'routines') {
      const r = await mutate((db) => createRoutine(db, 'New routine', { draft: true }));
      router.push(`/routine/${r.id}`);
    } else if (tab === 'workouts') {
      const w = await mutate((db) => createWorkout(db, 'New workout', { draft: true }));
      router.push(`/workout/${w.id}`);
    } else {
      const e = await mutate((db) => createExercise(db, { name: q.trim() || 'New exercise' }, { draft: true }));
      router.push(`/exercise/${e.id}`);
    }
  };

  const needle = q.trim().toLowerCase();
  const exercises = (data?.exercises ?? []).filter(
    (e) => !needle || e.name.toLowerCase().includes(needle) || e.category.toLowerCase().includes(needle) || e.tags.some((t) => t.toLowerCase().includes(needle)),
  );

  return (
    <View style={styles.screen}>
      <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'routines', label: 'Routines' },
            { value: 'workouts', label: 'Workouts' },
            { value: 'exercises', label: 'Exercises' },
          ]}
        />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {tab === 'exercises' && <Input placeholder="Search exercises" value={q} onChangeText={setQ} style={{ flex: 1 }} clearButtonMode="while-editing" />}
          <Button title={`New ${tab.slice(0, -1)}`} icon="add" onPress={create} style={tab === 'exercises' ? undefined : { flex: 1 }} />
        </View>
      </View>

      {tab === 'routines' && (
        <FlatList
          data={data?.routines ?? []}
          keyExtractor={(r) => r.id}
          ListEmptyComponent={<Empty icon="calendar-outline" title="No routines" body="A routine assigns workouts to days of the week." />}
          renderItem={({ item }) => (
            <ListRow
              title={item.name}
              subtitle={`${item.cycle_weeks === 1 ? 'Weekly' : `${item.cycle_weeks}-week rotation`}${data?.settings.activeRoutineId === item.id ? ' · Active' : ''}`}
              onPress={() => router.push(`/routine/${item.id}`)}
            />
          )}
        />
      )}

      {tab === 'workouts' && (
        <FlatList
          data={data?.workouts ?? []}
          keyExtractor={(w) => w.id}
          ListEmptyComponent={<Empty icon="barbell-outline" title="No workouts" body="A workout is a list of exercises, optionally grouped into supersets or circuits." />}
          renderItem={({ item }) => (
            <ListRow
              title={item.name}
              subtitle={`${item.item_count} exercise${item.item_count === 1 ? '' : 's'}`}
              onPress={() => router.push(`/workout/${item.id}`)}
            />
          )}
        />
      )}

      {tab === 'exercises' && (
        <FlatList
          data={exercises}
          keyExtractor={(e) => e.id}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Empty
              icon="body-outline"
              title={needle ? 'No matches' : 'No exercises yet'}
              body={needle ? `Tap "New exercise" to create "${q.trim()}".` : 'Exercises are blank templates you configure however you like. You can also import a file in Settings.'}
            />
          }
          renderItem={({ item }) => (
            <ListRow
              title={item.name}
              subtitle={[item.category, TRACKING_LABELS[item.tracking]].filter(Boolean).join(' · ')}
              onPress={() => router.push(`/exercise/${item.id}`)}
            />
          )}
        />
      )}
    </View>
  );
}
