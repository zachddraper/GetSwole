import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/tabs';
import { Platform, type ViewStyle } from 'react-native';
import { colors } from '../../components/theme';

// Taller bar with the icons lifted off the bottom edge. On the web (home-screen app on iPhone) the home-indicator
// inset comes from CSS env(); max() keeps a minimum gap even if the browser reports 0.
const tabBarStyle: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({
        height: 'calc(72px + max(env(safe-area-inset-bottom), 20px))',
        paddingTop: 8,
        paddingBottom: 'calc(10px + max(env(safe-area-inset-bottom), 20px))',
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
