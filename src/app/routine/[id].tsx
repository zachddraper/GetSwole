import { showAlert } from '../../components/Dialog';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { PickerModal } from '../../components/PickerModal';
import { colors, space } from '../../components/theme';
import { Button, Card, Field, Input, ListRow, SectionTitle, Segmented, styles } from '../../components/ui';
import { deleteRoutine, duplicateRoutine, getRoutine, saveDraft, getSettings, listWorkouts, setRoutineDay, setSetting, updateRoutine, type Settings } from '../../db/repo';
import { exportRoutine } from '../../db/transfer';
import { toLocalDate, WEEKDAYS } from '../../lib/dates';
import { askIncludeWeights, sharePack } from '../../lib/files';
import { weekIndexFor } from '../../lib/schedule';
import { useData, useDb, useMutate } from '../../lib/useData';
import { useDraftGuard } from '../../lib/useDraftGuard';

const UNSET = '__unset__';
const REST = '__rest__';
// Show Monday first; weekday numbers stay 0 = Sunday.
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function RoutineEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useData(
    async (db) => ({ r: await getRoutine(db, id), workouts: await listWorkouts(db), settings: await getSettings(db) }),
    id,
  );
  if (!data?.r) return <View style={styles.screen} />;
  return <RoutineForm key={data.r.routine.id} data={{ ...data, r: data.r }} />;
}

function RoutineForm({
  data,
}: {
  data: { r: NonNullable<Awaited<ReturnType<typeof getRoutine>>>; workouts: Awaited<ReturnType<typeof listWorkouts>>; settings: Settings };
}) {
  const id = data.r.routine.id;
  const db = useDb();
  const mutate = useMutate();
  const [name, setName] = useState(data.r.routine.name);
  const [week, setWeek] = useState(0);
  const [pickDay, setPickDay] = useState<number | null>(null);
  const isDraft = !!data.r.routine.draft;
  const { markSaved } = useDraftGuard('routine', id, isDraft);

  const { routine, days } = data.r;
  const active = data.settings.activeRoutineId === id;
  const wname = new Map(data.workouts.map((w) => [w.id, w.name]));
  const currentWeek = weekIndexFor(routine, new Date());

  const saveName = () => mutate((db) => updateRoutine(db, id, { name: name.trim() || 'Untitled routine' }));

  const save = async () => {
    await saveName();
    if (isDraft) await mutate((db) => saveDraft(db, 'routine', id));
    markSaved();
    router.back();
  };

  const duplicate = async () => {
    await saveName();
    const copy = await mutate((db) => duplicateRoutine(db, id));
    if (copy) router.replace(`/routine/${copy.id}`);
  };

  const dayLabel = (weekday: number) => {
    const d = days.find((x) => x.week_index === week && x.weekday === weekday);
    if (!d) return { title: 'Not scheduled', set: false };
    if (!d.workout_id) return { title: 'Rest', set: true };
    return { title: wname.get(d.workout_id) ?? 'Rest', set: true };
  };

  const setCycle = (n: number) => {
    // Anchor the rotation so the current week stays "Week 1" when changing length.
    mutate((db) => updateRoutine(db, id, { cycle_weeks: n, start_date: toLocalDate() }));
    setWeek(0);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: isDraft ? 'New routine' : name || 'Routine',
          headerLeft: isDraft ? () => <Button title="Cancel" kind="ghost" onPress={() => router.back()} /> : undefined,
        }}
      />
      <Card>
        <Field label="Name">
          <Input value={name} onChangeText={setName} onEndEditing={saveName} selectTextOnFocus autoFocus={isDraft} />
        </Field>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '600' }}>Active routine</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>Today&apos;s workout comes from the active routine.</Text>
          </View>
          <Switch
            value={active}
            trackColor={{ true: colors.accent }}
            onValueChange={(v) => mutate((db) => setSetting(db, 'active_routine_id', v ? id : null))}
          />
        </View>
      </Card>

      <SectionTitle>Repeats every</SectionTitle>
      <Segmented
        value={String(routine.cycle_weeks)}
        onChange={(v) => setCycle(Number(v))}
        options={[
          { value: '1', label: '1 week' },
          { value: '2', label: '2 weeks' },
          { value: '3', label: '3 weeks' },
          { value: '4', label: '4 weeks' },
        ]}
      />
      {routine.cycle_weeks > 1 && (
        <View style={{ marginTop: space.md }}>
          <Segmented
            value={String(week)}
            onChange={(v) => setWeek(Number(v))}
            options={Array.from({ length: routine.cycle_weeks }, (_, i) => ({
              value: String(i),
              label: `Week ${i + 1}${i === currentWeek ? ' •' : ''}`,
            }))}
          />
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>• = this week</Text>
        </View>
      )}

      <SectionTitle>Schedule</SectionTitle>
      <View style={{ borderRadius: 12, overflow: 'hidden' }}>
        {ORDER.map((wd) => {
          const l = dayLabel(wd);
          return <ListRow key={wd} title={WEEKDAYS[wd]} subtitle={l.title} onPress={() => setPickDay(wd)} />;
        })}
      </View>

      <View style={{ marginTop: space.xl, gap: space.sm }}>
        <Button title="Save" icon="checkmark" onPress={save} />
        {!isDraft && (
          <>
        <Button title="Duplicate routine" icon="copy-outline" kind="secondary" onPress={duplicate} />
        <Button
          title="Share routine"
          icon="share-outline"
          kind="secondary"
          onPress={() => askIncludeWeights(async (w) => sharePack(await exportRoutine(db, id, w), routine.name))}
        />
        <Button
          title="Delete routine"
          icon="trash-outline"
          kind="danger"
          onPress={() =>
            showAlert(`Delete "${routine.name}"?`, 'Workouts and history are kept.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  await mutate((db) => deleteRoutine(db, id));
                  router.back();
                },
              },
            ])
          }
        />
          </>
        )}
      </View>

      <PickerModal<string>
        visible={pickDay != null}
        title={pickDay != null ? WEEKDAYS[pickDay] : ''}
        selected={(() => {
          const d = days.find((x) => x.week_index === week && x.weekday === pickDay);
          return d ? d.workout_id ?? REST : UNSET;
        })()}
        options={[
          { value: REST, label: 'Rest day' },
          ...data.workouts.map((w) => ({ value: w.id, label: w.name, subtitle: `${w.item_count} exercises` })),
          { value: UNSET, label: 'Not scheduled' },
        ]}
        onSelect={(v) => {
          if (pickDay == null) return;
          const val = v === UNSET ? undefined : v === REST ? null : v;
          mutate((db) => setRoutineDay(db, id, week, pickDay, val));
        }}
        onClose={() => setPickDay(null)}
      />
      {data.workouts.length === 0 && (
        <Text style={{ color: colors.muted, marginTop: space.md, textAlign: 'center' }}>Create workouts in Plan → Workouts to schedule them here.</Text>
      )}
    </ScrollView>
  );
}
