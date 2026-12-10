import { showAlert } from '../../components/Dialog';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { colors, space } from '../../components/theme';
import { Button, Card, Field, IconButton, Input, styles } from '../../components/ui';
import { deleteSession, getSession, getSessionSets, getSettings, updateSessionNotes } from '../../db/repo';
import { formatDate, formatDuration } from '../../lib/dates';
import { describeSet } from '../../lib/format';
import type { SessionSet } from '../../lib/types';
import { useData, useMutate } from '../../lib/useData';

export default function HistoryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const mutate = useMutate();
  const { data } = useData(
    async (db) => ({ session: await getSession(db, id), sets: await getSessionSets(db, id), settings: await getSettings(db) }),
    id,
  );
  if (!data?.session) return <View style={styles.screen} />;
  const { session, sets, settings } = data;

  // Group consecutive sets by exercise (sets are ordered by position then set index).
  const blocks: { key: string; name: string; sets: SessionSet[] }[] = [];
  for (const s of sets) {
    const last = blocks[blocks.length - 1];
    const key = `${s.item_id ?? s.exercise_name}-${s.exercise_name}`;
    if (last && last.key === key) last.sets.push(s);
    else blocks.push({ key, name: s.exercise_name, sets: [s] });
  }

  const remove = () =>
    showAlert('Delete this log?', 'This removes it from your history and PRs.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await mutate((db) => deleteSession(db, id));
          router.back();
        },
      },
    ]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: session.workout_name,
          // If this page was opened directly (e.g. the app reopened here), there's nothing to go back to.
          headerLeft: router.canGoBack() ? undefined : () => <IconButton name="chevron-back" color={colors.accent} label="History" onPress={() => router.replace('/history')} />,
        }}
      />
      <Text style={{ color: colors.muted, marginBottom: space.md }}>
        {formatDate(session.date)} · {formatDuration(session.started_at, session.finished_at)}
      </Text>
      {blocks.map((b, bi) => (
        <Card key={`${b.key}-${bi}`}>
          <Text style={{ fontSize: 17, fontWeight: '700', marginBottom: space.sm }}>{b.name}</Text>
          {b.sets.map((s, i) => (
            <View key={s.id} style={{ flexDirection: 'row', paddingVertical: 3 }}>
              <Text style={{ width: 56, color: colors.muted }}>Set {i + 1}</Text>
              <Text style={{ fontSize: 15 }}>{describeSet(s, settings.units)}</Text>
            </View>
          ))}
        </Card>
      ))}
      {!blocks.length && <Text style={{ color: colors.muted }}>No sets were logged.</Text>}
      <Field label="Notes">
        <Input
          multiline
          defaultValue={session.notes}
          onEndEditing={(e) => mutate((db) => updateSessionNotes(db, id, e.nativeEvent.text))}
          placeholder="How did it go?"
          style={{ minHeight: 80, textAlignVertical: 'top' }}
        />
      </Field>
      <Button title="Delete log" kind="danger" icon="trash-outline" onPress={remove} />
    </ScrollView>
  );
}
