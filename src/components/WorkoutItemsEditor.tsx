import { showAlert } from './Dialog';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { memo, useState, type ReactElement } from 'react';
import { Pressable, Text, View } from 'react-native';
import ReorderableList, { useReorderableDrag, type ReorderableListReorderEvent } from 'react-native-reorderable-list';
import type { WorkoutDetail } from '../db/repo';
import { removeItem, saveItemOrder, setGroupKind, updateItem } from '../db/repo';
import { describeTarget } from '../lib/format';
import { groupPosition, linkWithPrevious, moveItem, unlink } from '../lib/groups';
import { newId } from '../lib/id';
import type { GroupKind, ResolvedItem } from '../lib/types';
import { useMutate } from '../lib/useData';
import { ItemConfigModal } from './ItemConfigModal';
import { PickerModal } from './PickerModal';
import { colors, radius, space } from './theme';

type Action = 'configure' | 'swap' | 'up' | 'down' | 'link' | 'unlink' | 'kind' | 'exercise' | 'remove';

/**
 * Drag-to-reorder list of a workout's exercises with superset/circuit grouping, swap, configure and remove.
 * Every change is written straight to the workout template.
 */
export function WorkoutItemsEditor({
  detail,
  header,
  footer,
}: {
  detail: WorkoutDetail;
  header?: ReactElement;
  footer?: ReactElement;
}) {
  const mutate = useMutate();
  const [items, setItems] = useState<ResolvedItem[]>(detail.items);
  const [source, setSource] = useState(detail.items);
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const [configFor, setConfigFor] = useState<ResolvedItem | null>(null);
  // Fresh data from the database replaces the optimistic local copy.
  if (source !== detail.items) {
    setSource(detail.items);
    setItems(detail.items);
  }

  const persist = async (next: ResolvedItem[]) => {
    setItems(next);
    await mutate((db) => saveItemOrder(db, detail.workout.id, next.map((r) => ({ id: r.item.id, group_id: r.item.group_id }))));
  };

  // Apply a pure group operation to the plain {id, group_id} list and map back to resolved items.
  const applyGroups = (op: (list: { id: string; group_id: string | null }[]) => { id: string; group_id: string | null }[], base = items) => {
    const out = op(base.map((r) => ({ id: r.item.id, group_id: r.item.group_id })));
    const byId = new Map(base.map((r) => [r.item.id, r]));
    return out.map((o) => {
      const r = byId.get(o.id)!;
      return { ...r, item: { ...r.item, group_id: o.group_id } };
    });
  };

  const onReorder = ({ from, to }: ReorderableListReorderEvent) => {
    if (from === to) return;
    const moved = moveItem(items, from, to);
    // Dropped between two items of the same group? Join it. Otherwise keep its own group (normalized later).
    const above = moved[to - 1]?.item.group_id;
    const below = moved[to + 1]?.item.group_id;
    const self = moved[to];
    const gid = above && above === below ? above : self.item.group_id && (self.item.group_id === above || self.item.group_id === below) ? self.item.group_id : null;
    moved[to] = { ...self, item: { ...self.item, group_id: gid } };
    persist(applyGroups((l) => l, moved));
  };

  const act = async (index: number, a: Action) => {
    const r = items[index];
    if (!r) return;
    switch (a) {
      case 'configure':
        setConfigFor(r);
        break;
      case 'up':
        if (index > 0) onReorder({ from: index, to: index - 1 });
        break;
      case 'down':
        if (index < items.length - 1) onReorder({ from: index, to: index + 1 });
        break;
      case 'exercise':
        router.push(`/exercise/${r.exercise.id}`);
        break;
      case 'swap':
        router.push(`/pick-exercise?mode=swap&workoutId=${detail.workout.id}&itemId=${r.item.id}`);
        break;
      case 'link':
        await persist(applyGroups((l) => linkWithPrevious(l, index, newId)));
        break;
      case 'unlink':
        await persist(applyGroups((l) => unlink(l, index, newId)));
        break;
      case 'kind': {
        const gid = r.item.group_id;
        if (!gid) break;
        const next: GroupKind = detail.groups.get(gid) === 'circuit' ? 'superset' : 'circuit';
        await mutate((db) => setGroupKind(db, gid, next));
        break;
      }
      case 'remove':
        showAlert(`Remove ${r.exercise.name}?`, 'It is removed from this workout only.', [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: () => {
              setItems(items.filter((_, i) => i !== index));
              mutate((db) => removeItem(db, r.item.id));
            },
          },
        ]);
        break;
    }
  };

  const menuItem = menuFor != null ? items[menuFor] : null;
  const menuOptions: { value: Action; label: string }[] = [];
  if (menuItem && menuFor != null) {
    menuOptions.push({ value: 'configure', label: 'Sets, reps & notes for this workout' });
    menuOptions.push({ value: 'swap', label: 'Swap for another exercise' });
    if (menuFor > 0) menuOptions.push({ value: 'up', label: 'Move up' });
    if (menuFor < items.length - 1) menuOptions.push({ value: 'down', label: 'Move down' });
    const linkedAbove = menuFor > 0 && !!menuItem.item.group_id && items[menuFor - 1].item.group_id === menuItem.item.group_id;
    if (menuFor > 0 && !linkedAbove) menuOptions.push({ value: 'link', label: 'Group with exercise above' });
    if (menuItem.item.group_id) {
      menuOptions.push({ value: 'unlink', label: 'Remove from group' });
      const kind = detail.groups.get(menuItem.item.group_id) ?? 'superset';
      menuOptions.push({ value: 'kind', label: `Change group to ${kind === 'circuit' ? 'superset' : 'circuit'}` });
    }
    menuOptions.push({ value: 'exercise', label: 'Edit exercise' });
    menuOptions.push({ value: 'remove', label: 'Remove from workout' });
  }

  return (
    <>
      <ReorderableList
        data={items}
        keyExtractor={(r) => r.item.id}
        onReorder={onReorder}
        testID="workout-items"
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        contentContainerStyle={{ padding: space.lg, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => (
          <EditorRow
            r={item}
            pos={groupPosition(items.map((x) => x.item), index)}
            kind={item.item.group_id ? detail.groups.get(item.item.group_id) ?? 'superset' : null}
            canLink={index > 0}
            linked={!!item.item.group_id && items[index - 1]?.item.group_id === item.item.group_id}
            onPress={() => act(index, 'configure')}
            onMenu={() => setMenuFor(index)}
            onToggleLink={() => act(index, item.item.group_id && items[index - 1]?.item.group_id === item.item.group_id ? 'unlink' : 'link')}
          />
        )}
      />
      <PickerModal<Action>
        visible={menuFor != null}
        title={menuItem?.exercise.name ?? ''}
        options={menuOptions}
        onSelect={(a) => menuFor != null && act(menuFor, a)}
        onClose={() => setMenuFor(null)}
      />
      <ItemConfigModal
        item={configFor}
        onClose={() => setConfigFor(null)}
        onSave={(patch) => configFor && mutate((db) => updateItem(db, configFor.item.id, patch))}
        onEditExercise={() => configFor && router.push(`/exercise/${configFor.exercise.id}`)}
      />
    </>
  );
}

const EditorRow = memo(function EditorRow({
  r,
  pos,
  kind,
  canLink,
  linked,
  onPress,
  onMenu,
  onToggleLink,
}: {
  r: ResolvedItem;
  pos: ReturnType<typeof groupPosition>;
  kind: GroupKind | null;
  canLink: boolean;
  linked: boolean;
  onPress: () => void;
  onMenu: () => void;
  onToggleLink: () => void;
}) {
  const drag = useReorderableDrag();
  const grouped = pos !== 'none';
  return (
    <View>
      {canLink && (
        <Pressable onPress={onToggleLink} hitSlop={6} style={{ alignSelf: 'center', paddingVertical: 2 }} accessibilityLabel={linked ? 'Unlink' : 'Link with above'}>
          <Ionicons name={linked ? 'link' : 'unlink-outline'} size={16} color={linked ? colors.group : colors.border} />
        </Pressable>
      )}
      {pos === 'first' && (
        <Text style={{ color: colors.group, fontWeight: '800', fontSize: 12, marginBottom: 4, letterSpacing: 0.5 }}>
          {(kind ?? 'superset').toUpperCase()}
        </Text>
      )}
      <Pressable
        onPress={onPress}
        onLongPress={drag}
        delayLongPress={250}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: grouped ? colors.groupSoft : colors.card,
          borderRadius: radius.md,
          borderLeftWidth: grouped ? 4 : 0,
          borderLeftColor: colors.group,
          paddingVertical: 12,
          paddingHorizontal: space.md,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Pressable onPressIn={drag} hitSlop={10} style={{ paddingRight: space.md }} accessibilityLabel="Drag to reorder">
          <Ionicons name="reorder-three" size={24} color={colors.muted} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '600' }} numberOfLines={1}>
            {r.exercise.name}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            {describeTarget(r)}
            {r.rest_seconds ? ` · rest ${r.rest_seconds}s` : ''}
            {r.item.notes ? ` · ${r.item.notes}` : ''}
          </Text>
        </View>
        <Pressable onPress={onMenu} hitSlop={10} accessibilityLabel="More">
          <Ionicons name="ellipsis-horizontal" size={22} color={colors.muted} />
        </Pressable>
      </Pressable>
    </View>
  );
});
