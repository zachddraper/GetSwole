import { showAlert } from '../../components/Dialog';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, Switch, Text, View } from 'react-native';
import { colors, space } from '../../components/theme';
import { Button, Card, Chip, Field, IconButton, Input, NumberInput, SectionTitle, Segmented, styles } from '../../components/ui';
import { deleteExercise, duplicateExercise, exerciseHistory, getExercise, getSettings, saveDraft, updateExercise, type Settings } from '../../db/repo';
import { exportExercise } from '../../db/transfer';
import { formatDate, formatSeconds } from '../../lib/dates';
import { askIncludeWeights, sharePack } from '../../lib/files';
import { describeSet, formatWeight } from '../../lib/format';
import { computePRs } from '../../lib/prs';
import { TRACKING_LABELS, type DistanceUnit, type Exercise, type Tracking } from '../../lib/types';
import { useData, useDb, useMutate } from '../../lib/useData';
import { useDraftGuard } from '../../lib/useDraftGuard';

export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useData(
    async (db) => ({ exercise: await getExercise(db, id), history: await exerciseHistory(db, id), settings: await getSettings(db) }),
    id,
  );
  if (!data?.exercise) return <View style={styles.screen} />;
  return <ExerciseForm key={data.exercise.id} exercise={data.exercise} history={data.history} settings={data.settings} />;
}

function ExerciseForm({
  exercise,
  history,
  settings,
}: {
  exercise: Exercise;
  history: Awaited<ReturnType<typeof exerciseHistory>>;
  settings: Settings;
}) {
  const id = exercise.id;
  const db = useDb();
  const mutate = useMutate();
  const [draft, setDraft] = useState<Exercise>(exercise);
  const [tagsText, setTagsText] = useState(exercise.tags.join(', '));
  const [videosText, setVideosText] = useState(exercise.video_urls.join('\n'));

  const isNew = !!exercise.draft;
  const { markSaved } = useDraftGuard('exercise', id, isNew);
  const set = (patch: Partial<Exercise>) => setDraft({ ...draft, ...patch });

  const save = async (close = true) => {
    const tags = tagsText.split(',').map((t) => t.trim()).filter(Boolean);
    const video_urls = videosText.split(/\s+/).map((t) => t.trim()).filter(Boolean);
    await mutate((db) => updateExercise(db, id, { ...draft, name: draft.name.trim() || 'Untitled', tags, video_urls }));
    if (close) {
      if (isNew) await mutate((db) => saveDraft(db, 'exercise', id));
      markSaved();
      router.back();
    }
  };

  const duplicate = async () => {
    await save(false);
    const copy = await mutate((db) => duplicateExercise(db, id));
    if (copy) router.replace(`/exercise/${copy.id}`);
  };

  const share = () =>
    askIncludeWeights(async (w) => {
      await save(false);
      await sharePack(await exportExercise(db, id, w), draft.name);
    });

  const remove = () =>
    showAlert(`Delete "${draft.name}"?`, 'It is removed from every workout. Your logged history is kept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await mutate((db) => deleteExercise(db, id));
          router.back();
        },
      },
    ]);

  const prs = computePRs(history);
  const t = draft.tracking;
  const recent = groupByDate(history).slice(0, 8);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen
        options={{
          title: isNew ? 'New exercise' : draft.name || 'Exercise',
          headerLeft: () => <Button title="Cancel" kind="ghost" onPress={() => router.back()} />,
          headerRight: () => <Button title="Save" kind="ghost" onPress={() => save()} />,
        }}
      />
      <Card>
        <Field label="Name">
          <Input value={draft.name} onChangeText={(name) => set({ name })} placeholder="e.g. Goblet squat" autoFocus={isNew} selectTextOnFocus />
        </Field>
        <Field label="Category">
          <Input value={draft.category} onChangeText={(category) => set({ category })} placeholder="e.g. Strength, Warmup, Stretch" />
        </Field>
        <Field label="Tags (comma separated)">
          <Input value={tagsText} onChangeText={setTagsText} placeholder="e.g. Lower, Core, Balance" />
        </Field>
      </Card>

      <SectionTitle>How it&apos;s counted</SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.md }}>
          {(Object.keys(TRACKING_LABELS) as Tracking[]).map((k) => (
            <Chip
              key={k}
              label={TRACKING_LABELS[k]}
              active={t === k}
              onPress={() =>
                set({
                  tracking: k,
                  // Sensible defaults when switching type; the user can still change any of them.
                  uses_weight: k === 'weight_reps' ? true : k === 'to_failure' ? draft.uses_weight : false,
                  default_seconds: k === 'time' ? (draft.default_seconds ?? 30) : draft.default_seconds,
                  default_distance: k === 'distance' ? (draft.default_distance ?? 1) : draft.default_distance,
                })
              }
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Field label="Sets">
            <NumberInput value={draft.default_sets} onChange={(v) => set({ default_sets: Math.max(1, v ?? 1) })} style={{ width: 70 }} />
          </Field>
          {(t === 'weight_reps' || t === 'reps') && (
            <Field label="Reps">
              <NumberInput value={draft.default_reps} onChange={(v) => set({ default_reps: v })} style={{ width: 70 }} />
            </Field>
          )}
          {t === 'time' && (
            <Field label="Seconds">
              <NumberInput value={draft.default_seconds} onChange={(v) => set({ default_seconds: v })} style={{ width: 80 }} />
            </Field>
          )}
          {t === 'distance' && (
            <Field label={`Distance (${draft.distance_unit})`}>
              <NumberInput decimal value={draft.default_distance} onChange={(v) => set({ default_distance: v })} style={{ width: 80 }} />
            </Field>
          )}
          <Field label="Rest (sec)">
            <NumberInput value={draft.rest_seconds} onChange={(v) => set({ rest_seconds: v })} style={{ width: 80 }} placeholder="—" />
          </Field>
        </View>
        {t === 'distance' && (
          <Field label="Distance unit">
            <Segmented<DistanceUnit>
              value={draft.distance_unit}
              onChange={(distance_unit) => set({ distance_unit })}
              options={[
                { value: 'mi', label: 'Miles' },
                { value: 'km', label: 'Kilometers' },
                { value: 'm', label: 'Meters' },
              ]}
            />
          </Field>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 16 }}>Uses weight</Text>
          <Switch value={draft.uses_weight} onValueChange={(uses_weight) => set({ uses_weight })} trackColor={{ true: colors.accent }} />
        </View>
        {draft.uses_weight && (
          <View style={{ flexDirection: 'row', gap: space.md, marginTop: space.md }}>
            <Field label={`Current weight (${settings.units})`}>
              <NumberInput decimal value={draft.working_weight} onChange={(v) => set({ working_weight: v })} style={{ width: 100 }} />
            </Field>
            <Field label={`+/- step (${settings.units})`}>
              <NumberInput decimal value={draft.weight_increment} onChange={(v) => set({ weight_increment: v ?? settings.defaultIncrement })} style={{ width: 100 }} />
            </Field>
          </View>
        )}
      </Card>

      <SectionTitle>Notes & videos</SectionTitle>
      <Card>
        <Field label="Notes">
          <Input multiline value={draft.notes} onChangeText={(notes) => set({ notes })} placeholder="Form cues, setup, etc." style={{ minHeight: 70, textAlignVertical: 'top' }} />
        </Field>
        <Field label="Video links (one per line)">
          <Input multiline value={videosText} onChangeText={setVideosText} placeholder="https://youtube.com/..." autoCapitalize="none" keyboardType="url" style={{ minHeight: 50, textAlignVertical: 'top' }} />
        </Field>
        {draft.video_urls.map((u) => (
          <View key={u} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton name="play-circle-outline" color={colors.accent} onPress={() => Linking.openURL(u)} label="Open video" />
            <Text style={{ flex: 1, color: colors.accent }} numberOfLines={1} onPress={() => Linking.openURL(u)}>
              {u}
            </Text>
          </View>
        ))}
      </Card>

      <SectionTitle>Personal records</SectionTitle>
      <Card>
        {!history.length && <Text style={{ color: colors.muted }}>No logged sets yet.</Text>}
        {prs.heaviest && <PrRow label="Heaviest" value={formatWeight(prs.heaviest.weight, settings.units)} date={prs.heaviest.date} />}
        {prs.bestE1RM && prs.bestE1RM.reps > 1 && (
          <PrRow label="Est. 1RM" value={`${formatWeight(prs.bestE1RM.value, settings.units)} (${prs.bestE1RM.reps} × ${prs.bestE1RM.weight})`} date={prs.bestE1RM.date} />
        )}
        {prs.mostReps && <PrRow label="Most reps" value={String(prs.mostReps.reps)} date={prs.mostReps.date} />}
        {prs.longestTime && <PrRow label="Longest" value={formatSeconds(prs.longestTime.seconds)} date={prs.longestTime.date} />}
        {prs.longestDistance && <PrRow label="Farthest" value={`${prs.longestDistance.distance} ${draft.distance_unit}`} date={prs.longestDistance.date} />}
      </Card>

      {recent.length > 0 && (
        <>
          <SectionTitle>Recent</SectionTitle>
          <Card>
            {recent.map((g) => (
              <View key={g.date} style={{ marginBottom: space.sm }}>
                <Text style={{ fontWeight: '700' }}>{formatDate(g.date)}</Text>
                <Text style={{ color: colors.muted }}>{g.sets.map((s) => describeSet(s, settings.units, draft.distance_unit)).join(', ')}</Text>
              </View>
            ))}
          </Card>
        </>
      )}

      <Button title="Save" icon="checkmark" onPress={() => save()} style={{ marginBottom: space.sm }} />
      {!isNew && (
        <>
          <Button title="Duplicate exercise" kind="secondary" icon="copy-outline" onPress={duplicate} style={{ marginBottom: space.sm }} />
          <Button title="Share exercise" kind="ghost" icon="share-outline" onPress={share} style={{ marginBottom: space.sm }} />
          <Button title="Delete exercise" kind="danger" icon="trash-outline" onPress={remove} />
        </>
      )}
    </ScrollView>
  );
}

function PrRow({ label, value, date }: { label: string; value: string; date: string }) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 4 }}>
      <Text style={{ width: 90, color: colors.muted }}>{label}</Text>
      <Text style={{ flex: 1, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: colors.muted }}>{formatDate(date)}</Text>
    </View>
  );
}

function groupByDate<T extends { date: string }>(rows: T[]): { date: string; sets: T[] }[] {
  const out: { date: string; sets: T[] }[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.date === r.date) last.sets.push(r);
    else out.push({ date: r.date, sets: [r] });
  }
  return out;
}
