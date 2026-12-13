import * as Crypto from 'expo-crypto';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { colors } from '../components/theme';
import { DialogHost } from '../components/Dialog';
import { DbProvider } from '../db/DbProvider';
import { setIdGenerator } from '../lib/id';

setIdGenerator(Crypto.randomUUID);

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <DbProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            // iOS 26 makes native headers transparent by default, which hid the top of forms under the header.
            headerTransparent: false,
            headerStyle: { backgroundColor: colors.bg },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            headerTintColor: colors.accent,
            headerTitleStyle: { color: colors.text },
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="session/[id]" options={{ title: 'Workout', gestureEnabled: false }} />
          <Stack.Screen name="workout/[id]" options={{ title: 'Workout' }} />
          <Stack.Screen name="routine/[id]" options={{ title: 'Routine' }} />
          <Stack.Screen name="exercise/[id]" options={{ title: 'Exercise', presentation: 'modal' }} />
          <Stack.Screen name="pick-exercise" options={{ title: 'Choose exercise', presentation: 'modal' }} />
          <Stack.Screen name="history/[id]" options={{ title: 'Workout log' }} />
        </Stack>
        <DialogHost />
      </DbProvider>
    </GestureHandlerRootView>
  );
}
