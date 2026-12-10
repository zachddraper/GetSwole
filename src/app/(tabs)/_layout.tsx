import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/tabs';
import { Platform, type ViewStyle } from 'react-native';
import { colors } from '../../components/theme';

// Bar with equal space above the icons and below the labels. On the web (home-screen app on iPhone) the gap is
// sized from the home-indicator inset (CSS env(), about 34px on Face ID iPhones), with a minimum if it's reported as 0.
const PAD = 'calc(max(env(safe-area-inset-bottom), 16px) * 0.7)';
const tabBarStyle: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({
        height: `calc(54px + 2 * ${PAD})`,
        paddingTop: PAD,
        paddingBottom: PAD,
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
