import { showAlert } from '../../components/Dialog';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { RestBanner, SetTimer } from '../../components/Timers';
import { colors, radius, space } from '../../components/theme';
import { Button, Card, Field, IconButton, Input, NumberInput, styles } from '../../components/ui';
import { WorkoutItemsEditor } from '../../components/WorkoutItemsEditor';
import {
  deleteSession,
  finishSession,
  getSession,
  getSessionSets,
  getSettings,
  getWorkoutDetail,
  logSet,
  setWorkingWeight,
  unlogSet,
  updateSessionNotes,
  type SetValues,
} from '../../db/repo';
import { takeSnapshot } from '../../db/transfer';
import { formatSeconds } from '../../lib/dates';
import { describeTarget, formatWeight } from '../../lib/format';
import type { GroupKind, ResolvedItem, SessionSet } from '../../lib/types';
import { useData, useMutate } from '../../lib/useData';

type DraftKey = `${string}:${number}`;

export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const mutate = useMutate();
  const [editing, setEditing] = useState(false);
  // Explicit open/closed choices (by item id / group id). Without one, an exercise or superset opens
  // automatically when everything above it is checked off, and exercises added mid-workout open too.
  // A choice only holds while the thing's done/not-done state is unchanged, so finishing it (in any order) collapses it.
  const [openChoice, setOpenChoice] = useState<Record<string, { open: boolean; done: boolean }>>({});
  const [initialItems, setInitialItems] = useState<Set<string> | null>(null);
  const [drafts, setDrafts] = useState<Record<DraftKey, Partial<SetValues>>>({});
  const [rest, setRest] = useState<{ seconds: number; key: number } | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const { data } = useData(
    async (db) => {
      const session = await getSession(db, id);
      const detail = session?.workout_id ? await getWorkoutDetail(db, session.workout_id) : null;
      return { session, detail, sets: await getSessionSets(db, id), settings: await getSettings(db) };
    },
    id,
  );

  // Update the elapsed clock every 30s.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  if (data?.session && notes == null) setNotes(data.session.notes);
  if (data?.session && initialItems == null) setInitialItems(new Set((data.detail?.items ?? []).map((ri) => ri.item.id)));

  if (!data?.session) return <View style={styles.screen} />;
  const { session, detail, sets, settings } = data;
  const logged = new Map<DraftKey, SessionSet>(sets.filter((s) => s.item_id).map((s) => [`${s.item_id}:${s.set_index}` as DraftKey, s]));
  const elapsed = Math.max(0, Math.floor((now - Date.parse(session.started_at)) / 60000));

  const finish = () => {
    if (!sets.length) {
      showAlert('No sets checked off', 'Discard this workout instead?', [
        { text: 'Keep going', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: discard },
      ]);
      return;
    }
    showAlert('Finish workout?', `${sets.length} set${sets.length === 1 ? '' : 's'} will be saved to History.`, [
      { text: 'Keep going', style: 'cancel' },
      {
        text: 'Finish',
        onPress: async () => {
          await mutate((db) => finishSession(db, id, notes ?? undefined));
          await mutate((db) => takeSnapshot(db, `Finished ${session.workout_name}`)).catch(() => {});
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          // Leave the session for the History tab (it lists this workout at the top).
          if (router.canDismiss()) router.dismissAll();
          router.navigate('/history');
        },
      },
    ]);
  };

  const discard = async () => {
    await mutate((db) => deleteSession(db, id));
    router.back();
  };

  const confirmDiscard = () =>
    showAlert('Discard workout?', 'Nothing from this session will be saved.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: discard },
    ]);

  const toggleSet = async (ri: ResolvedItem, setIndex: number, override?: Partial<SetValues>) => {
    const key: DraftKey = `${ri.item.id}:${setIndex}`;
    if (logged.has(key) && !override) {
      await mutate((db) => unlogSet(db, id, ri.item.id, setIndex));
      return;
    }
    const v = setValues(ri, { ...drafts[key], ...override });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await mutate((db) => logSet(db, id, ri, setIndex, v));
    if (ri.rest_seconds) setRest({ seconds: ri.rest_seconds, key: Date.now() });
  };

  // The check on an exercise header: complete every remaining target set, or clear them all if it's already done.
  // Works on a single exercise or a whole superset/circuit.
  const toggleExercise = async (items: ResolvedItem[]) => {
    const ids = new Set(items.map((ri) => ri.item.id));
    const mine = [...logged.values()].filter((s) => s.item_id != null && ids.has(s.item_id));
    const allDone = items.every(itemDone);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await mutate(async (db) => {
      if (allDone) {
        for (const s of mine) await unlogSet(db, id, s.item_id!, s.set_index);
        return;
      }
      for (const ri of items) {
        for (let i = 0; i < ri.sets; i++) {
          const key: DraftKey = `${ri.item.id}:${i}`;
          if (!logged.has(key)) await logSet(db, id, ri, i, setValues(ri, drafts[key] ?? {}));
        }
      }
    });
  };

  const setDraft = (key: DraftKey, patch: Partial<SetValues>) => setDrafts((d) => ({ ...d, [key]: { ...d[key], ...patch } }));

  const changeWeight = (ri: ResolvedItem, w: number | null) => mutate((db) => setWorkingWeight(db, ri.exercise.id, w));

  const header = (
    <Stack.Screen
      options={{
        title: session.workout_name,
        headerLeft: () => <Button title="Discard" kind="ghost" onPress={confirmDiscard} />,
        headerRight: () => <Button title={editing ? 'Done' : 'Edit'} kind="ghost" onPress={() => setEditing(!editing)} />,
      }}
    />
  );

  if (editing && detail) {
    return (
      <View style={styles.screen}>
        {header}
        <WorkoutItemsEditor
          detail={detail}
          header={
            <Text style={{ color: colors.muted, marginBottom: space.md }}>
              Changes here update the &ldquo;{detail.workout.name}&rdquo; workout itself. Hold ≡ to drag, tap 🔗 to group, ⋯ to swap or configure.
            </Text>
          }
          footer={
            <Button
              title="Add exercise"
              icon="add"
              kind="secondary"
              style={{ marginTop: space.md }}
              onPress={() => router.push(`/pick-exercise?mode=add&workoutId=${detail.workout.id}`)}
            />
          }
        />
      </View>
    );
  }

  const doneCounts = new Map<string, number>();
  for (const s of logged.values()) if (s.item_id) doneCounts.set(s.item_id, (doneCounts.get(s.item_id) ?? 0) + 1);
  function itemDone(ri: ResolvedItem) {
    return (doneCounts.get(ri.item.id) ?? 0) >= ri.sets;
  }

  const isOpen = (key: string, done: boolean, auto: boolean) => {
    const c = openChoice[key];
    return c && c.done === done ? c.open : auto;
  };
  const choose = (key: string, done: boolean, open: boolean) => setOpenChoice((o) => ({ ...o, [key]: { open, done } }));
  const isNew = (ri: ResolvedItem) => !!initialItems && !initialItems.has(ri.item.id);

  // Split items into blocks: a group (superset/circuit) or a single exercise.
  const blocks: { gid: string | null; kind: GroupKind | null; items: ResolvedItem[] }[] = [];
  for (const ri of detail?.items ?? []) {
    const last = blocks[blocks.length - 1];
    if (ri.item.group_id && last?.gid === ri.item.group_id) last.items.push(ri);
    else blocks.push({ gid: ri.item.group_id, kind: ri.item.group_id ? detail!.groups.get(ri.item.group_id) ?? 'superset' : null, items: [ri] });
  }

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 120 }]} keyboardShouldPersistTaps="handled">
        <Text style={{ color: colors.muted, marginBottom: space.md }}>
          {elapsed} min · {sets.length} set{sets.length === 1 ? '' : 's'} done
        </Text>
        {!detail && <Text style={{ color: colors.muted }}>This workout was deleted. You can still finish to save the sets you logged.</Text>}
        {blocks.map((b, bi) => {
          const aboveDone = blocks.slice(0, bi).every((x) => x.items.every(itemDone));
          if (!b.gid) {
            const ri = b.items[0];
            const done = itemDone(ri);
            const open = isOpen(ri.item.id, done, !done && (aboveDone || isNew(ri)));
            return (
              <ExerciseCard
                key={ri.item.id}
                ri={ri}
                units={settings.units}
                logged={logged}
                drafts={drafts}
                onToggle={toggleSet}
                onDraft={setDraft}
                onWeight={changeWeight}
                expanded={open}
                onExpand={() => choose(ri.item.id, done, !open)}
                onCheckAll={() => toggleExercise([ri])}
              />
            );
          }
          const gid = b.gid;
          const done = b.items.every(itemDone);
          const doneItems = b.items.filter(itemDone).length;
          // Auto-open the superset you're up to: everything above is checked off and this one isn't yet.
          const auto = !done && (aboveDone || b.items.some(isNew));
          const open = isOpen(gid, done, auto);
          return (
            <View key={gid} style={{ borderLeftWidth: 4, borderLeftColor: done ? colors.success : colors.group, paddingLeft: space.sm, marginBottom: space.md }}>
              <Pressable
                onPress={() => choose(gid, done, !open)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                testID={`group-${bi}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: open ? 6 : 0, paddingVertical: 4 }}
              >
                <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.group} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.group, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>
                    {(b.kind ?? 'superset').toUpperCase()} · {doneItems}/{b.items.length} DONE
                  </Text>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }} numberOfLines={open ? undefined : 1}>
                    {b.items.map((ri) => ri.exercise.name).join(' + ')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => toggleExercise(b.items)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={done ? 'Uncheck superset' : 'Check off superset'}
                >
                  <Ionicons name={done ? 'checkmark-circle' : 'checkmark-circle-outline'} size={32} color={done ? colors.success : colors.border} />
                </Pressable>
              </Pressable>
              {open && b.items.map((ri) => (
                <ExerciseCard
                  key={ri.item.id}
                  ri={ri}
                  units={settings.units}
                  logged={logged}
                  drafts={drafts}
                  onToggle={toggleSet}
                  onDraft={setDraft}
                  onWeight={changeWeight}
                  expanded={isOpen(ri.item.id, itemDone(ri), !itemDone(ri) && isNew(ri))}
                  onExpand={() => choose(ri.item.id, itemDone(ri), !isOpen(ri.item.id, itemDone(ri), !itemDone(ri) && isNew(ri)))}
                  onCheckAll={() => toggleExercise([ri])}
                />
              ))}
            </View>
          );
        })}
        {detail && !detail.items.length && <Text style={{ color: colors.muted, marginBottom: space.md }}>No exercises in this workout yet.</Text>}
        {detail && (
          <Button
            title="Add exercise"
            icon="add"
            kind="secondary"
            style={{ marginBottom: space.lg }}
            onPress={() => router.push(`/pick-exercise?mode=add&workoutId=${detail.workout.id}`)}
          />
        )}
        <Field label="Session notes">
          <Input
            multiline
            value={notes ?? ''}
            onChangeText={setNotes}
            onEndEditing={() => mutate((db) => updateSessionNotes(db, id, notes ?? ''))}
            placeholder="Energy, soreness, anything"
            style={{ minHeight: 60, textAlignVertical: 'top' }}
          />
        </Field>
        <Button title="Finish workout" icon="checkmark-done" onPress={finish} />
      </ScrollView>
      <RestBanner request={rest} />
    </View>
  );
}

function ExerciseCard({
  ri,
  units,
  logged,
  drafts,
  onToggle,
  onDraft,
  onWeight,
  expanded,
  onExpand,
  onCheckAll,
}: {
  expanded: boolean;
  onExpand: () => void;
  onCheckAll: () => void;
  ri: ResolvedItem;
  units: string;
  logged: Map<DraftKey, SessionSet>;
  drafts: Record<DraftKey, Partial<SetValues>>;
  onToggle: (ri: ResolvedItem, setIndex: number, override?: Partial<SetValues>) => void;
  onDraft: (key: DraftKey, patch: Partial<SetValues>) => void;
  onWeight: (ri: ResolvedItem, w: number | null) => void;
}) {
  const ex = ri.exercise;
  const t = ex.tracking;
  const inc = ex.weight_increment || 5;
  // Show extra rows for sets logged beyond the target (e.g. after lowering the set count).
  const maxLogged = Math.max(-1, ...[...logged.values()].filter((s) => s.item_id === ri.item.id).map((s) => s.set_index));
  const rows = Math.max(ri.sets, maxLogged + 1);
  const [extra, setExtra] = useState(0);
  const total = rows + extra;
  const doneCount = Array.from({ length: total }, (_, i) => logged.has(`${ri.item.id}:${i}`)).filter(Boolean).length;
  const allDone = doneCount >= ri.sets;

  return (
    <Card style={allDone ? { borderColor: colors.success, borderWidth: 1 } : undefined}>
      <Pressable
        onPress={onExpand}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        testID={`exercise-${ex.name}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
      >
        <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={20} color={colors.muted} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: '800' }} numberOfLines={expanded ? undefined : 1}>
            {ex.name}
          </Text>
          <Text style={{ color: colors.muted }} numberOfLines={expanded ? undefined : 1}>
            {doneCount}/{ri.sets} sets · {describeTarget(ri)}
            {ex.uses_weight && ex.working_weight != null ? ` · ${formatWeight(ex.working_weight, units)}` : ''}
          </Text>
        </View>
        <Pressable onPress={onCheckAll} hitSlop={10} accessibilityRole="button" accessibilityLabel={allDone ? 'Uncheck exercise' : 'Check off exercise'}>
          <Ionicons name={allDone ? 'checkmark-circle' : 'checkmark-circle-outline'} size={32} color={allDone ? colors.success : colors.border} />
        </Pressable>
      </Pressable>
      {expanded && (
        <View style={{ marginTop: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.sm }}>
            <Text style={{ flex: 1, color: colors.muted }}>{ri.rest_seconds ? `Rest ${formatSeconds(ri.rest_seconds)} between sets` : ''}</Text>
            {ex.video_urls[0] && <IconButton name="logo-youtube" color={colors.danger} onPress={() => Linking.openURL(ex.video_urls[0])} label="Watch video" />}
            <IconButton name="information-circle-outline" color={colors.muted} onPress={() => router.push(`/exercise/${ex.id}`)} label="Exercise details" />
          </View>
      {(!!ri.item.notes || !!ex.notes) && <Text style={{ color: colors.muted, marginBottom: space.sm, fontStyle: 'italic' }}>{ri.item.notes || ex.notes}</Text>}

      {ex.uses_weight && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm }}>
          <Text style={{ color: colors.muted, width: 56 }}>Weight</Text>
          <StepButton icon="remove" onPress={() => onWeight(ri, Math.max(0, round((ex.working_weight ?? 0) - inc)))} />
          <NumberInput decimal value={ex.working_weight} onChange={(w) => onWeight(ri, w)} placeholder="0" style={{ width: 90, fontWeight: '700' }} />
          <StepButton icon="add" onPress={() => onWeight(ri, round((ex.working_weight ?? 0) + inc))} />
          <Text style={{ color: colors.muted }}>{units}</Text>
        </View>
      )}

      {Array.from({ length: total }, (_, i) => {
        const key: DraftKey = `${ri.item.id}:${i}`;
        const done = logged.get(key);
        const d = drafts[key] ?? {};
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: space.sm, opacity: done ? 0.65 : 1 }}>
            <Text style={{ width: 48, color: colors.muted, fontWeight: '600' }}>Set {i + 1}</Text>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {(t === 'weight_reps' || t === 'reps' || t === 'to_failure') &&
                (() => {
                  const reps = done ? done.reps : (d.reps ?? (t === 'to_failure' ? null : ri.reps));
                  const setReps = (v: number | null) => (done ? onToggle(ri, i, { reps: v, weight: done.weight }) : onDraft(key, { reps: v }));
                  return (
                    <>
                      <StepButton small icon="remove" label="Fewer reps" onPress={() => setReps(Math.max(0, (reps ?? 0) - 1))} />
                      <NumberInput value={reps} onChange={setReps} placeholder={t === 'to_failure' ? 'max' : 'reps'} style={{ width: 48, textAlign: 'center', paddingHorizontal: 4 }} />
                      <StepButton small icon="add" label="More reps" onPress={() => setReps((reps ?? 0) + 1)} />
                      {ex.uses_weight && (
                        <Text style={{ color: colors.muted, flexShrink: 1 }} numberOfLines={1}>
                          × {formatWeight(done ? done.weight : ex.working_weight, units)}
                        </Text>
                      )}
                    </>
                  );
                })()}
              {t === 'time' &&
                (done ? (
                  <Text style={{ fontWeight: '700' }}>{formatSeconds(done.seconds ?? 0)}</Text>
                ) : (
                  <SetTimer seconds={d.seconds ?? ri.seconds ?? 30} onComplete={(s) => onToggle(ri, i, { seconds: s })} />
                ))}
              {t === 'distance' && (
                <>
                  <NumberInput
                    decimal
                    value={done ? done.distance : (d.distance ?? ri.distance)}
                    onChange={(distance) => (done ? onToggle(ri, i, { distance, weight: done.weight }) : onDraft(key, { distance }))}
                    style={{ width: 72 }}
                  />
                  <Text style={{ color: colors.muted }}>{ex.distance_unit}</Text>
                </>
              )}
            </View>
            <Pressable
              onPress={() => onToggle(ri, i)}
              hitSlop={8}
              accessibilityLabel={done ? 'Uncheck set' : 'Complete set'}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: done ? colors.success : colors.bg,
                borderWidth: done ? 0 : 1.5,
                borderColor: colors.border,
              }}
            >
              <Ionicons name="checkmark" size={24} color={done ? '#fff' : colors.border} />
            </Pressable>
          </View>
        );
      })}
      <Pressable onPress={() => setExtra(extra + 1)} style={{ paddingTop: 6 }}>
        <Text style={{ color: colors.accent, fontWeight: '600' }}>+ Add set</Text>
      </Pressable>
        </View>
      )}
    </Card>
  );
}

function StepButton({ icon, onPress, small, label }: { icon: 'add' | 'remove'; onPress: () => void; small?: boolean; label?: string }) {
  const size = small ? 32 : 40;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={small ? 2 : 6}
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: radius.sm,
        backgroundColor: pressed ? colors.accent : colors.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      {({ pressed }) => <Ionicons name={icon} size={small ? 18 : 22} color={pressed ? '#fff' : colors.accent} />}
    </Pressable>
  );
}

function setValues(ri: ResolvedItem, d: Partial<SetValues>): SetValues {
  const t = ri.exercise.tracking;
  return {
    weight: ri.exercise.uses_weight ? (d.weight ?? ri.exercise.working_weight ?? null) : null,
    reps: t === 'weight_reps' || t === 'reps' || t === 'to_failure' ? (d.reps ?? (t === 'to_failure' ? null : ri.reps)) : null,
    seconds: t === 'time' ? (d.seconds ?? ri.seconds) : null,
    distance: t === 'distance' ? (d.distance ?? ri.distance) : null,
  };
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}
