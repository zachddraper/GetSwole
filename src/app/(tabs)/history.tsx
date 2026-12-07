import { router } from 'expo-router';
import { FlatList, View } from 'react-native';
import { Empty, ListRow, styles } from '../../components/ui';
import { listHistory } from '../../db/repo';
import { formatDate, formatDuration } from '../../lib/dates';
import { useData } from '../../lib/useData';

export default function HistoryScreen() {
  const { data } = useData((db) => listHistory(db));
  return (
    <View style={styles.screen}>
      <FlatList
        data={data ?? []}
        keyExtractor={(s) => s.id}
        ListEmptyComponent={<Empty icon="time-outline" title="No workouts logged yet" body="Finish a workout and it shows up here." />}
        renderItem={({ item }) => (
          <ListRow
            title={item.workout_name}
            subtitle={[
              formatDate(item.date),
              `${item.exercise_count} exercise${item.exercise_count === 1 ? '' : 's'}`,
              `${item.set_count} set${item.set_count === 1 ? '' : 's'}`,
              formatDuration(item.started_at, item.finished_at),
            ]
              .filter(Boolean)
              .join(' · ')}
            onPress={() => router.push(`/history/${item.id}`)}
          />
        )}
      />
    </View>
  );
}
