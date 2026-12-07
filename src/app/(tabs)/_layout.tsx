import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/tabs';
import { Platform, type ViewStyle } from 'react-native';
import { colors } from '../../components/theme';

// Taller bar with icons lifted off the bottom. On the web (home-screen app on iPhone) add the home-indicator inset
// via CSS, since the browser reports it through env() rather than to the native safe-area API.
const tabBarStyle: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({
        height: 'calc(74px + env(safe-area-inset-bottom))',
        paddingTop: 8,
        paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
      } as unknown as ViewStyle)
    : { paddingTop: 6 };

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.accent,
        headerTitleStyle: { color: colors.text },
        sceneStyle: { backgroundColor: colors.bg },
        tabBarStyle: tabBarStyle,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Today', tabBarIcon: ({ color, size }) => <Ionicons name="today" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="plan"
        options={{ title: 'Plan', tabBarIcon: ({ color, size }) => <Ionicons name="list" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="history"
        options={{ title: 'History', tabBarIcon: ({ color, size }) => <Ionicons name="time" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: ({ color, size }) => <Ionicons name="settings" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
