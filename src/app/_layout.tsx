import * as Crypto from 'expo-crypto';
import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { colors } from '../components/theme';
import type { Db } from '../db/db';
import { discardDrafts } from '../db/repo';
import { migrate } from '../db/schema';
import { setIdGenerator } from '../lib/id';

setIdGenerator(Crypto.randomUUID);

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SQLiteProvider
        databaseName="getswole.db"
        onInit={async (db) => {
          await migrate(db as unknown as Db);
          await discardDrafts(db as unknown as Db);
        }}
      >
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
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}
