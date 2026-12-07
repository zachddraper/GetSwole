import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, SectionList, Text, View } from 'react-native';
import { colors, radius, space } from '../../components/theme';
import { Chip, Empty, Input, ListRow, Segmented, styles } from '../../components/ui';
import {
  allWorkoutTags,
  createExercise,
  createRoutine,
  createWorkout,
  getSettings,
  listExercises,
  listRoutines,
  listWorkouts,
  groupWorkouts,
} from '../../db/repo';
import { TRACKING_LABELS } from '../../lib/types';
import { useData, useMutate } from '../../lib/useData';

type Tab = 'routines' | 'workouts' | 'exercises';

export default function PlanScreen() {
  const [tab, setTab] = useState<Tab>('routines');
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const mutate = useMutate();
  const { data } = useData(async (db) => ({
    routines: await listRoutines(db),
    workouts: await listWorkouts(db),
    exercises: await listExercises(db),
    settings: await getSettings(db),
  }));

  const create = async () => {
    const name = q.trim();
    if (tab === 'routines') {
      const r = await mutate((db) => createRoutine(db, name || 'New routine', { draft: true }));
      router.push(`/routine/${r.id}`);
    } else if (tab === 'workouts') {
      const w = await mutate((db) => createWorkout(db, name || 'New workout', { draft: true }));
      router.push(`/workout/${w.id}`);
    } else {
      const e = await mutate((db) => createExercise(db, { name: name || 'New exercise' }, { draft: true }));
      router.push(`/exercise/${e.id}`);
    }
  };

  const needle = q.trim().toLowerCase();
  const has = (s: string) => s.toLowerCase().includes(needle);

  const routines = (data?.routines ?? []).filter((r) => !needle || has(r.name));
  const exercises = (data?.exercises ?? []).filter((e) => !needle || has(e.name) || has(e.category) || e.tags.some(has));

  const allWorkouts = data?.workouts ?? [];
  const tags = allWorkoutTags(allWorkouts);
  const activeTag = tag && tags.includes(tag) ? tag : null;
  const workouts = allWorkouts.filter((w) => (!activeTag || w.tags.some((t) => t.toLowerCase() === activeTag.toLowerCase())) && (!needle || has(w.name) || w.tags.some(has)));
  const sections = groupWorkouts(workouts, data?.settings.activeRoutineId ?? null);
  // While filtering, show every match rather than hiding them in collapsed sections.
  const filtering = !!needle || !!activeTag;
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const noun = tab.slice(0, -1);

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
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'stretch' }}>
          <Input placeholder={`Search ${tab}`} value={q} onChangeText={setQ} style={{ flex: 1, minWidth: 0 }} clearButtonMode="while-editing" />
          <Pressable
            onPress={create}
            accessibilityLabel={`New ${noun}`}
            accessibilityRole="button"
            style={({ pressed }) => ({
              width: 44,
              borderRadius: radius.sm,
              backgroundColor: colors.accent,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Ionicons name="add" size={26} color="#fff" />
          </Pressable>
        </View>
        {tab === 'workouts' && tags.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
            <Chip label="All" active={!activeTag} onPress={() => setTag(null)} />
            {tags.map((t) => (
              <Chip key={t} label={t} active={activeTag === t} onPress={() => setTag(activeTag === t ? null : t)} />
            ))}
          </ScrollView>
        )}
      </View>

      {tab === 'routines' && (
        <FlatList
          data={routines}
          keyExtractor={(r) => r.id}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Empty icon="calendar-outline" title={needle ? 'No matches' : 'No routines'} body={needle ? `Tap + to create "${q.trim()}".` : 'A routine assigns workouts to days of the week.'} />
          }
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
        <SectionList
          sections={sections.map((s) => (!filtering && collapsed.has(s.key) ? { ...s, data: [] } : s))}
          keyExtractor={(w, i) => `${w.id}-${i}`}
          keyboardShouldPersistTaps="handled"
          stickySectionHeadersEnabled={false}
          ListEmptyComponent={
            <Empty
              icon="barbell-outline"
              title={filtering ? 'No matches' : 'No workouts'}
              body={filtering ? 'Try another search or tag.' : 'A workout is a list of exercises, optionally grouped into supersets or circuits.'}
            />
          }
          renderSectionHeader={({ section }) => {
            const open = filtering || !collapsed.has(section.key);
            return (
              <Pressable
                onPress={() => toggle(section.key)}
                disabled={filtering}
                testID={`section-${section.title}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs }}
              >
                <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.muted} />
                <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 }} numberOfLines={1}>
                  {section.title}
                  {section.key === data?.settings.activeRoutineId ? ' · Active' : ''}
                </Text>
                <Text style={{ fontSize: 13, color: colors.muted }}>{section.count}</Text>
              </Pressable>
            );
          }}
          renderItem={({ item }) => (
            <ListRow
              title={item.name}
              subtitle={[`${item.item_count} exercise${item.item_count === 1 ? '' : 's'}`, ...item.tags].join(' · ')}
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
              body={needle ? `Tap + to create "${q.trim()}".` : 'Exercises are blank templates you configure however you like. You can also import a file in Settings.'}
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
