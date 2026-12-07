import { useSyncExternalStore } from 'react';
import { Alert, Modal, Platform, Pressable, Text, View } from 'react-native';
import { colors, radius, space } from './theme';

export interface DialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

interface DialogState {
  title: string;
  message?: string;
  buttons: DialogButton[];
}

let current: DialogState | null = null;
const listeners = new Set<() => void>();
function set(s: DialogState | null) {
  current = s;
  listeners.forEach((l) => l());
}

/**
 * Cross-platform replacement for Alert.alert. Native uses the system alert; web (where
 * react-native-web's Alert does nothing) shows an in-app dialog rendered by <DialogHost />.
 */
export function showAlert(title: string, message?: string, buttons: DialogButton[] = [{ text: 'OK' }]) {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons);
    return;
  }
  set({ title, message, buttons });
}

export function DialogHost() {
  const d = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => current,
  );
  if (!d) return null;
  const cancel = d.buttons.find((b) => b.style === 'cancel');
  const close = (b?: DialogButton) => {
    set(null);
    b?.onPress?.();
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => close(cancel)}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: space.xl }} onPress={() => close(cancel)}>
        <Pressable style={{ backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
          <Text style={{ fontSize: 18, fontWeight: '800', marginBottom: space.sm }}>{d.title}</Text>
          {!!d.message && <Text style={{ color: colors.muted, fontSize: 15, marginBottom: space.lg }}>{d.message}</Text>}
          <View style={{ gap: space.sm }}>
            {d.buttons.map((b, i) => (
              <Pressable
                key={i}
                onPress={() => close(b)}
                style={({ pressed }) => ({
                  paddingVertical: 12,
                  borderRadius: radius.md,
                  alignItems: 'center',
                  backgroundColor: b.style === 'cancel' ? colors.bg : b.style === 'destructive' ? '#FEE2E2' : colors.accentSoft,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text
                  style={{
                    fontSize: 16,
                    fontWeight: '700',
                    color: b.style === 'cancel' ? colors.text : b.style === 'destructive' ? colors.danger : colors.accent,
                  }}
                >
                  {b.text}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
