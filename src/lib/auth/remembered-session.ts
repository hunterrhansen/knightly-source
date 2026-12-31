import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { z } from 'zod';

const schema = z.object({ userId: z.string(), sessionId: z.string() });
export type Remembered = z.infer<typeof schema>;
/** How long sign-in may take before the device's own copy opens without it. */
const PATIENCE_MS = 1000;
const storageKey = (clerkKey: string) => `knightly.session.v1.${clerkKey}`;

const parse = (stored: string | null) => {
  try {
    return stored ? schema.parse(JSON.parse(stored)) : null;
  } catch {
    return null;
  }
};

/** Who was signed in here last, offered only while sign-in itself is slow or
 * cannot be reached, so saved data opens at once and offline. It holds no credential and grants
 * nothing on the server. Signing out forgets it. */
export function useRememberedSession(
  enabled: boolean,
  clerkKey: string,
  loaded: boolean,
  live: Remembered | null,
): Remembered | null {
  const [remembered, setRemembered] = useState<Remembered | null>(null);
  const userId = live?.userId;
  const sessionId = live?.sessionId;
  useEffect(() => {
    if (!enabled) return;
    const key = storageKey(clerkKey);
    if (loaded) {
      setRemembered(null);
      void (
        userId && sessionId
          ? AsyncStorage.setItem(key, JSON.stringify({ userId, sessionId }))
          : AsyncStorage.removeItem(key)
      ).catch(() => {});
      return;
    }
    let active = true;
    const offline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    const timer = setTimeout(
      () =>
        void AsyncStorage.getItem(key).then(
          (stored) => {
            if (active) setRemembered(parse(stored));
          },
          () => {},
        ),
      offline ? 0 : PATIENCE_MS,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [enabled, clerkKey, loaded, userId, sessionId]);
  return enabled && !loaded ? remembered : null;
}
