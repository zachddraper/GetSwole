import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { colors, radius, space } from './theme';

export interface PickerOption<T> {
  value: T;
  label: string;
  subtitle?: string;
}

/** A simple bottom-sheet style list picker. */
export function PickerModal<T>({
  visible,
  title,
  options,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: PickerOption<T>[];
  selected?: T;
  onSelect: (v: T) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} />
      <View style={{ backgroundColor: colors.card, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, maxHeight: '70%', paddingBottom: 32 }}>
        <Text style={{ fontSize: 17, fontWeight: '700', padding: space.lg, textAlign: 'center' }}>{title}</Text>
        <ScrollView>
          {options.map((o, i) => (
            <Pressable
              key={i}
              onPress={() => {
                onSelect(o.value);
                onClose();
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 14,
                paddingHorizontal: space.lg,
                backgroundColor: pressed ? colors.bg : undefined,
                borderTopWidth: 0.5,
                borderTopColor: colors.border,
              })}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16 }}>{o.label}</Text>
                {!!o.subtitle && <Text style={{ color: colors.muted, fontSize: 13 }}>{o.subtitle}</Text>}
              </View>
              {selected === o.value && <Ionicons name="checkmark" size={20} color={colors.accent} />}
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}
