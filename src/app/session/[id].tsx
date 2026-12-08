import { showAlert } from "../../components/Dialog";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { RestBanner, SetTimer } from "../../components/Timers";
import { colors, radius, space } from "../../components/theme";
import {
  Button,
  Card,
  Field,
  IconButton,
  Input,
  NumberInput,
  styles,
} from "../../components/ui";
import { WorkoutItemsEditor } from "../../components/WorkoutItemsEditor";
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
} from "../../db/repo";
import { takeSnapshot } from "../../db/transfer";
import { formatSeconds } from "../../lib/dates";
import { describeTarget, formatWeight } from "../../lib/format";
import type { GroupKind, ResolvedItem, SessionSet } from "../../lib/types";
import { useData, useMutate } from "../../lib/useData";

type DraftKey = `${string}:${number}`;

export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const mutate = useMutate();
  const [editing, setEditing] = useState(false);
  // Exercises start collapsed; tap a header to open it.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggleExpanded = (itemId: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  const [drafts, setDrafts] = useState<Record<DraftKey, Partial<SetValues>>>(
    {},
  );
  const [rest, setRest] = useState<{ seconds: number; key: number } | null>(
    null,
  );
  const [notes, setNotes] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const { data } = useData(async (db) => {
    const session = await getSession(db, id);
    const detail = session?.workout_id
      ? await getWorkoutDetail(db, session.workout_id)
      : null;
    return {
      session,
      detail,
      sets: await getSessionSets(db, id),
      settings: await getSettings(db),
    };
  }, id);

  // Update the elapsed clock every 30s.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  if (data?.session && notes == null) setNotes(data.session.notes);

  if (!data?.session) return <View style={styles.screen} />;
  const { session, detail, sets, settings } = data;
  const logged = new Map<DraftKey, SessionSet>(
    sets
      .filter((s) => s.item_id)
      .map((s) => [`${s.item_id}:${s.set_index}` as DraftKey, s]),
  );
  const elapsed = Math.max(
    0,
    Math.floor((now - Date.parse(session.started_at)) / 60000),
  );

  const finish = () => {
    if (!sets.length) {
      showAlert("No sets checked off", "Discard this workout instead?", [
        { text: "Keep going", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: discard },
      ]);
      return;
    }
    showAlert(
      "Finish workout?",
      `${sets.length} set${sets.length === 1 ? "" : "s"} will be saved to History.`,
      [
        { text: "Keep going", style: "cancel" },
        {
          text: "Finish",
          onPress: async () => {
            await mutate((db) => finishSession(db, id, notes ?? undefined));
            await mutate((db) =>
              takeSnapshot(db, `Finished ${session.workout_name}`),
            ).catch(() => {});
            Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Success,
            ).catch(() => {});
            router.replace(`/history/${id}`);
          },
        },
      ],
    );
  };

  const discard = async () => {
    await mutate((db) => deleteSession(db, id));
    router.back();
  };

  const confirmDiscard = () =>
    showAlert("Discard workout?", "Nothing from this session will be saved.", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: discard },
    ]);

  const toggleSet = async (
    ri: ResolvedItem,
    setIndex: number,
    override?: Partial<SetValues>,
  ) => {
    const key: DraftKey = `${ri.item.id}:${setIndex}`;
    if (logged.has(key) && !override) {
      await mutate((db) => unlogSet(db, id, ri.item.id, setIndex));
      return;
    }
    const d = { ...drafts[key], ...override };
    const t = ri.exercise.tracking;
    const v: SetValues = {
      weight: ri.exercise.uses_weight
        ? (d.weight ?? ri.exercise.working_weight ?? null)
        : null,
      reps:
        t === "weight_reps" || t === "reps" || t === "to_failure"
          ? (d.reps ?? (t === "to_failure" ? null : ri.reps))
          : null,
      seconds: t === "time" ? (d.seconds ?? ri.seconds) : null,
      distance: t === "distance" ? (d.distance ?? ri.distance) : null,
    };
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await mutate((db) => logSet(db, id, ri, setIndex, v));
    if (ri.rest_seconds) setRest({ seconds: ri.rest_seconds, key: Date.now() });
  };

  const setDraft = (key: DraftKey, patch: Partial<SetValues>) =>
    setDrafts((d) => ({ ...d, [key]: { ...d[key], ...patch } }));

  const changeWeight = (ri: ResolvedItem, w: number | null) =>
    mutate((db) => setWorkingWeight(db, ri.exercise.id, w));

  const header = (
    <Stack.Screen
      options={{
        title: session.workout_name,
        headerLeft: () => (
          <Button title="Discard" kind="ghost" onPress={confirmDiscard} />
        ),
        headerRight: () => (
          <Button
            title={editing ? "Done" : "Edit"}
            kind="ghost"
            onPress={() => setEditing(!editing)}
          />
        ),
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
              Changes here update the &ldquo;{detail.workout.name}&rdquo;
              workout itself. Hold ≡ to drag, tap 🔗 to group, ⋯ to swap or
              configure.
            </Text>
          }
          footer={
            <Button
              title="Add exercise"
              icon="add"
              kind="secondary"
              style={{ marginTop: space.md }}
              onPress={() =>
                router.push(
                  `/pick-exercise?mode=add&workoutId=${detail.workout.id}`,
                )
              }
            />
          }
        />
      </View>
    );
  }

  // Split items into blocks: a group (superset/circuit) or a single exercise.
  const blocks: {
    gid: string | null;
    kind: GroupKind | null;
    items: ResolvedItem[];
  }[] = [];
  for (const ri of detail?.items ?? []) {
    const last = blocks[blocks.length - 1];
    if (ri.item.group_id && last?.gid === ri.item.group_id) last.items.push(ri);
    else
      blocks.push({
        gid: ri.item.group_id,
        kind: ri.item.group_id
          ? (detail!.groups.get(ri.item.group_id) ?? "superset")
          : null,
        items: [ri],
      });
  }

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 120 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={{ color: colors.muted, marginBottom: space.md }}>
          {elapsed} min · {sets.length} set{sets.length === 1 ? "" : "s"} done
        </Text>
        {!detail && (
          <Text style={{ color: colors.muted }}>
            This workout was deleted. You can still finish to save the sets you
            logged.
          </Text>
        )}
        {blocks.map((b) =>
          b.gid ? (
            <View
              key={b.gid}
              style={{
                borderLeftWidth: 4,
                borderLeftColor: colors.group,
                paddingLeft: space.sm,
                marginBottom: space.md,
              }}
            >
              <Text
                style={{
                  color: colors.group,
                  fontWeight: "800",
                  fontSize: 12,
                  marginBottom: 6,
                  letterSpacing: 0.5,
                }}
              >
                {(b.kind ?? "superset").toUpperCase()} · alternate between these
              </Text>
              {b.items.map((ri) => (
                <ExerciseCard
                  key={ri.item.id}
                  ri={ri}
                  units={settings.units}
                  logged={logged}
                  drafts={drafts}
                  onToggle={toggleSet}
                  onDraft={setDraft}
                  onWeight={changeWeight}
                  expanded={expanded.has(ri.item.id)}
                  onExpand={() => toggleExpanded(ri.item.id)}
                />
              ))}
            </View>
          ) : (
            <ExerciseCard
              key={b.items[0].item.id}
              ri={b.items[0]}
              units={settings.units}
              logged={logged}
              drafts={drafts}
              onToggle={toggleSet}
              onDraft={setDraft}
              onWeight={changeWeight}
              expanded={expanded.has(b.items[0].item.id)}
              onExpand={() => toggleExpanded(b.items[0].item.id)}
            />
          ),
        )}
        {detail && !detail.items.length && (
          <Card>
            <Text style={{ color: colors.muted, marginBottom: space.md }}>
              No exercises in this workout yet.
            </Text>
            <Button
              title="Add exercise"
              icon="add"
              kind="secondary"
              onPress={() =>
                router.push(
                  `/pick-exercise?mode=add&workoutId=${detail.workout.id}`,
                )
              }
            />
          </Card>
        )}
        <Field label="Session notes">
          <Input
            multiline
            value={notes ?? ""}
            onChangeText={setNotes}
            onEndEditing={() =>
              mutate((db) => updateSessionNotes(db, id, notes ?? ""))
            }
            placeholder="Energy, soreness, anything"
            style={{ minHeight: 60, textAlignVertical: "top" }}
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
}: {
  expanded: boolean;
  onExpand: () => void;
  ri: ResolvedItem;
  units: string;
  logged: Map<DraftKey, SessionSet>;
  drafts: Record<DraftKey, Partial<SetValues>>;
  onToggle: (
    ri: ResolvedItem,
    setIndex: number,
    override?: Partial<SetValues>,
  ) => void;
  onDraft: (key: DraftKey, patch: Partial<SetValues>) => void;
  onWeight: (ri: ResolvedItem, w: number | null) => void;
}) {
  const ex = ri.exercise;
  const t = ex.tracking;
  const inc = ex.weight_increment || 5;
  // Show extra rows for sets logged beyond the target (e.g. after lowering the set count).
  const maxLogged = Math.max(
    -1,
    ...[...logged.values()]
      .filter((s) => s.item_id === ri.item.id)
      .map((s) => s.set_index),
  );
  const rows = Math.max(ri.sets, maxLogged + 1);
  const [extra, setExtra] = useState(0);
  const total = rows + extra;
  const doneCount = Array.from({ length: total }, (_, i) =>
    logged.has(`${ri.item.id}:${i}`),
  ).filter(Boolean).length;
  const allDone = doneCount >= ri.sets;

  return (
    <Card
      style={
        allDone ? { borderColor: colors.success, borderWidth: 1 } : undefined
      }
    >
      <Pressable
        onPress={onExpand}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        testID={`exercise-${ex.name}`}
        style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}
      >
        <Ionicons
          name={expanded ? "chevron-down" : "chevron-forward"}
          size={20}
          color={colors.muted}
        />
        <View style={{ flex: 1 }}>
          <Text
            style={{ fontSize: 18, fontWeight: "800" }}
            numberOfLines={expanded ? undefined : 1}
          >
            {ex.name}
          </Text>
          <Text
            style={{ color: colors.muted }}
            numberOfLines={expanded ? undefined : 1}
          >
            {doneCount}/{ri.sets} sets · {describeTarget(ri)}
            {ex.uses_weight && ex.working_weight != null
              ? ` · ${formatWeight(ex.working_weight, units)}`
              : ""}
          </Text>
        </View>
        <Ionicons
          name={allDone ? "checkmark-circle" : "checkmark-circle-outline"}
          size={30}
          color={allDone ? colors.success : colors.border}
          accessibilityLabel={
            allDone ? "Exercise complete" : "Exercise not complete"
          }
        />
      </Pressable>
      {expanded && (
        <View style={{ marginTop: space.sm }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginBottom: space.sm,
            }}
          >
            <Text style={{ flex: 1, color: colors.muted }}>
              {ri.rest_seconds
                ? `Rest ${formatSeconds(ri.rest_seconds)} between sets`
                : ""}
            </Text>
            {ex.video_urls[0] && (
              <IconButton
                name="logo-youtube"
                color={colors.danger}
                onPress={() => Linking.openURL(ex.video_urls[0])}
                label="Watch video"
              />
            )}
            <IconButton
              name="information-circle-outline"
              color={colors.muted}
              onPress={() => router.push(`/exercise/${ex.id}`)}
              label="Exercise details"
            />
          </View>
          {(!!ri.item.notes || !!ex.notes) && (
            <Text
              style={{
                color: colors.muted,
                marginBottom: space.sm,
                fontStyle: "italic",
              }}
            >
              {ri.item.notes || ex.notes}
            </Text>
          )}

          {ex.uses_weight && (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: space.sm,
                marginBottom: space.sm,
              }}
            >
              <Text style={{ color: colors.muted, width: 56 }}>Weight</Text>
              <StepButton
                icon="remove"
                onPress={() =>
                  onWeight(
                    ri,
                    Math.max(0, round((ex.working_weight ?? 0) - inc)),
                  )
                }
              />
              <NumberInput
                decimal
                value={ex.working_weight}
                onChange={(w) => onWeight(ri, w)}
                placeholder="0"
                style={{ width: 90, fontWeight: "700" }}
              />
              <StepButton
                icon="add"
                onPress={() =>
                  onWeight(ri, round((ex.working_weight ?? 0) + inc))
                }
              />
              <Text style={{ color: colors.muted }}>{units}</Text>
            </View>
          )}

          {Array.from({ length: total }, (_, i) => {
            const key: DraftKey = `${ri.item.id}:${i}`;
            const done = logged.get(key);
            const d = drafts[key] ?? {};
            return (
              <View
                key={i}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 6,
                  gap: space.sm,
                  opacity: done ? 0.65 : 1,
                }}
              >
                <Text
                  style={{ width: 48, color: colors.muted, fontWeight: "600" }}
                >
                  Set {i + 1}
                </Text>
                <View
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: space.sm,
                  }}
                >
                  {(t === "weight_reps" ||
                    t === "reps" ||
                    t === "to_failure") && (
                    <>
                      <NumberInput
                        value={
                          done
                            ? done.reps
                            : (d.reps ?? (t === "to_failure" ? null : ri.reps))
                        }
                        onChange={(reps) =>
                          done
                            ? onToggle(ri, i, { reps, weight: done.weight })
                            : onDraft(key, { reps })
                        }
                        placeholder={t === "to_failure" ? "max" : "reps"}
                        style={{ width: 64 }}
                      />
                      <Text style={{ color: colors.muted }}>reps</Text>
                      {ex.uses_weight && (
                        <Text style={{ color: colors.muted }}>
                          ×{" "}
                          {formatWeight(
                            done ? done.weight : ex.working_weight,
                            units,
                          )}
                        </Text>
                      )}
                    </>
                  )}
                  {t === "time" &&
                    (done ? (
                      <Text style={{ fontWeight: "700" }}>
                        {formatSeconds(done.seconds ?? 0)}
                      </Text>
                    ) : (
                      <SetTimer
                        seconds={d.seconds ?? ri.seconds ?? 30}
                        onComplete={(s) => onToggle(ri, i, { seconds: s })}
                      />
                    ))}
                  {t === "distance" && (
                    <>
                      <NumberInput
                        decimal
                        value={
                          done ? done.distance : (d.distance ?? ri.distance)
                        }
                        onChange={(distance) =>
                          done
                            ? onToggle(ri, i, { distance, weight: done.weight })
                            : onDraft(key, { distance })
                        }
                        style={{ width: 72 }}
                      />
                      <Text style={{ color: colors.muted }}>
                        {ex.distance_unit}
                      </Text>
                    </>
                  )}
                </View>
                <Pressable
                  onPress={() => onToggle(ri, i)}
                  hitSlop={8}
                  accessibilityLabel={done ? "Uncheck set" : "Complete set"}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: done ? colors.success : colors.bg,
                    borderWidth: done ? 0 : 1.5,
                    borderColor: colors.border,
                  }}
                >
                  <Ionicons
                    name="checkmark"
                    size={24}
                    color={done ? "#fff" : colors.border}
                  />
                </Pressable>
              </View>
            );
          })}
          <Pressable
            onPress={() => setExtra(extra + 1)}
            style={{ paddingTop: 6 }}
          >
            <Text style={{ color: colors.accent, fontWeight: "600" }}>
              + Add set
            </Text>
          </Pressable>
        </View>
      )}
    </Card>
  );
}

function StepButton({
  icon,
  onPress,
}: {
  icon: "add" | "remove";
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: radius.sm,
        backgroundColor: pressed ? colors.accent : colors.accentSoft,
        alignItems: "center",
        justifyContent: "center",
      })}
    >
      {({ pressed }) => (
        <Ionicons
          name={icon}
          size={22}
          color={pressed ? "#fff" : colors.accent}
        />
      )}
    </Pressable>
  );
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}
