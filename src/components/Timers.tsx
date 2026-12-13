import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatSeconds } from '../lib/dates';
import { colors, radius, space } from './theme';

function useCountdown(onDone: () => void) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const done = useEffectEvent(onDone);
  useEffect(() => {
    if (endsAt == null) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= endsAt) {
        setEndsAt(null);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        done();
      }
    }, 250);
    return () => clearInterval(t);
  }, [endsAt]);
  return {
    running: endsAt != null,
    remaining: endsAt == null ? null : Math.max(0, (endsAt - now) / 1000),
    start: (seconds: number) => {
      setNow(Date.now());
      setEndsAt(Date.now() + seconds * 1000);
    },
    stop: () => setEndsAt(null),
    add: (seconds: number) => setEndsAt((e) => (e == null ? e : e + seconds * 1000)),
  };
}

/** Countdown for a timed set. Calls onComplete(seconds) when it reaches zero or is stopped early. */
export function SetTimer({ seconds, onComplete }: { seconds: number; onComplete: (secondsDone: number) => void }) {
  const startedRef = useRef(0);
  const c = useCountdown(() => onComplete(seconds));
  return (
    <Pressable
      onPress={() => {
        if (c.running) {
          const done = Math.round((Date.now() - startedRef.current) / 1000);
          c.stop();
          onComplete(Math.min(seconds, done));
        } else {
          startedRef.current = Date.now();
          c.start(seconds);
        }
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: radius.sm,
        backgroundColor: c.running ? colors.accent : colors.accentSoft,
      }}
    >
      <Ionicons name={c.running ? 'stop' : 'play'} size={14} color={c.running ? '#fff' : colors.accent} />
      <Text style={{ fontWeight: '700', fontVariant: ['tabular-nums'], color: c.running ? '#fff' : colors.accent }}>
        {formatSeconds(c.remaining ?? seconds)}
      </Text>
    </Pressable>
  );
}

/** Floating rest timer banner. Start it by changing `request` to a new object. */
export function RestBanner({ request }: { request: { seconds: number; key: number } | null }) {
  const c = useCountdown(() => {});
  useEffect(() => {
    if (request) c.start(request.seconds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.key]);
  if (!c.running || c.remaining == null) return null;
  return (
    <View
      style={{
        position: 'absolute',
        left: space.lg,
        right: space.lg,
        bottom: space.xl,
        backgroundColor: colors.text,
        borderRadius: radius.lg,
        padding: space.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
      }}
    >
      <Ionicons name="hourglass-outline" size={20} color="#fff" />
      <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', flex: 1, fontVariant: ['tabular-nums'] }}>
        Rest {formatSeconds(c.remaining)}
      </Text>
      <Pressable onPress={() => c.add(15)} hitSlop={8}>
        <Text style={{ color: '#fff', fontWeight: '700' }}>+15s</Text>
      </Pressable>
      <Pressable onPress={c.stop} hitSlop={8}>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>Skip</Text>
      </Pressable>
    </View>
  );
}
