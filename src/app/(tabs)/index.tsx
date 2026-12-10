import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { colors, space } from '../../components/theme';
import { AddButton, Button, Card, Empty, Input, ListRow, SectionTitle, styles } from '../../components/ui';
import { createWorkout, getToday, getWorkoutDetail, listWorkouts, startSession } from '../../db/repo';
import { formatDate, WEEKDAYS } from '../../lib/dates';
import { describeTarget } from '../../lib/format';
import { useData, useMutate } from '../../lib/useData';

export default function TodayScreen() {
  const mutate = useMutate();
  const [showOthers, setShowOthers] = useState(false);
  const [newName, setNewName] = useState('');
  const { data } = useData(async (db) => {
    const today = await getToday(db);
    const detail = today.workout ? await getWorkoutDetail(db, today.workout.id) : null;
    const workouts = await listWorkouts(db);
    return { today, detail, workouts };
  });

  if (!data) return <View style={styles.screen} />;
  const { today, detail, workouts } = data;

  const start = async (workoutId: string) => {
    const s = await mutate((db) => startSession(db, workoutId));
    router.push(`/session/${s.id}`);
  };

  // Create a (saved) workout on the spot and start it; exercises get added from the session screen.
  const startNew = async () => {
    const name = newName.trim() || `Workout ${formatDate(today.date)}`;
    const s = await mutate(async (db) => {
      const w = await createWorkout(db, name);
      return startSession(db, w.id);
    });
    setNewName('');
    setShowOthers(false);
    router.push(`/session/${s.id}`);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text }}>{WEEKDAYS[new Date().getDay()]}</Text>
      <Text style={{ color: colors.muted, marginBottom: space.lg }}>
        {formatDate(today.date)}
        {today.routine ? ` · ${today.routine.name}` : ''}
      </Text>

      {today.openSession && (
        <Card style={{ borderColor: colors.accent, borderWidth: 1.5 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: colors.accent }}>IN PROGRESS</Text>
          <Text style={{ fontSize: 20, fontWeight: '700', marginVertical: space.sm }}>{today.openSession.workout_name}</Text>
          <Button title="Resume workout" icon="play" onPress={() => router.push(`/session/${today.openSession!.id}`)} />
        </Card>
      )}

      {today.doneToday.map((s) => (
        <Card key={s.id} style={{ backgroundColor: colors.successSoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="checkmark-circle" size={22} color={colors.success} />
            <Text style={{ fontSize: 16, fontWeight: '700', flex: 1 }}>Done: {s.workout_name}</Text>
            <Button title="View" kind="ghost" onPress={() => router.push(`/history/${s.id}`)} />
          </View>
        </Card>
      ))}

      {!today.routine ? (
        <Card>
          <Empty
            icon="calendar-outline"
            title="No routine yet"
            body="Create exercises, put them in workouts, then assign workouts to days in a routine."
          />
          <Button title="Go to Plan" onPress={() => router.navigate('/plan')} />
        </Card>
      ) : today.plan.kind === 'workout' && detail ? (
        !today.openSession && (
          <Card>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.muted }}>TODAY&apos;S WORKOUT</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', marginVertical: space.sm }}>{detail.workout.name}</Text>
            {detail.items.map((ri) => (
              <View key={ri.item.id} style={{ flexDirection: 'row', paddingVertical: 4 }}>
                <View style={{ width: 4, borderRadius: 2, marginRight: 8, backgroundColor: ri.item.group_id ? colors.group : 'transparent' }} />
                <Text style={{ flex: 1, fontSize: 15 }}>{ri.exercise.name}</Text>
                <Text style={{ color: colors.muted }}>{describeTarget(ri)}</Text>
              </View>
            ))}
            {!detail.items.length && <Text style={{ color: colors.muted }}>This workout has no exercises yet.</Text>}
            <Button title="Start workout" icon="play" style={{ marginTop: space.lg }} onPress={() => start(detail.workout.id)} />
          </Card>
        )
      ) : (
        <Card style={{ alignItems: 'center' }}>
          <Ionicons name="bed-outline" size={40} color={colors.muted} />
          <Text style={{ fontSize: 20, fontWeight: '700', marginTop: space.sm }}>Rest day</Text>
          <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 4 }}>
            {today.plan.kind === 'none' ? 'Nothing is scheduled today.' : 'Recover well.'}
          </Text>
        </Card>
      )}

      {!today.openSession && (
        <>
          <SectionTitle right={<Button title={showOthers ? 'Hide' : 'Show'} kind="ghost" onPress={() => setShowOthers(!showOthers)} />}>
            Do a different workout
          </SectionTitle>
          {showOthers && (
            <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.sm }}>
              <Input
                placeholder="New workout name"
                value={newName}
                onChangeText={setNewName}
                onSubmitEditing={startNew}
                returnKeyType="go"
                style={{ flex: 1, minWidth: 0 }}
              />
              <AddButton onPress={startNew} label="Create and start workout" />
            </View>
          )}
          {showOthers && (
            <View style={{ borderRadius: 12, overflow: 'hidden' }}>
              {workouts.map((w) => (
                <ListRow
                  key={w.id}
                  title={w.name}
                  subtitle={`${w.item_count} exercise${w.item_count === 1 ? '' : 's'}`}
                  onPress={() => start(w.id)}
                  right={<Ionicons name="play-circle" size={26} color={colors.accent} />}
                />
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}
