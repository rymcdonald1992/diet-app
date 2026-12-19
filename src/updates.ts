// Instant (over-the-air) updates via EAS Update: new app code arrives without a TestFlight build.
// Checks when the app opens and whenever it comes back to the foreground, downloads in the
// background, then offers to restart into the new version.
import * as Updates from 'expo-updates';
import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';

const MIN_GAP_MS = 60_000;

export function useOtaUpdates() {
  const busy = useRef(false);
  const last = useRef(0);
  const offered = useRef(false);

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    const check = async () => {
      if (busy.current || offered.current || Date.now() - last.current < MIN_GAP_MS) return;
      busy.current = true;
      last.current = Date.now();
      try {
        const res = await Updates.checkForUpdateAsync();
        if (!res.isAvailable) return;
        const got = await Updates.fetchUpdateAsync();
        if (!got.isNew) return;
        offered.current = true;
        Alert.alert('App updated', 'A new version of My Diet is ready.', [
          { text: 'Later', style: 'cancel' },
          { text: 'Restart now', onPress: () => Updates.reloadAsync().catch(() => {}) },
        ]);
      } catch {
        // Offline or the update server is unreachable; try again next time.
      } finally {
        busy.current = false;
      }
    };
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);
}

/** "App code: update 3f2a1c (Dec 19, 4:05 PM)" or "App code: built in" for the Me tab. */
export function versionLabel(): string {
  const b = 'App code:';
  if (!Updates.isEnabled || Updates.isEmbeddedLaunch || !Updates.updateId) return `${b} built in${Updates.isEnabled ? '' : ' (instant updates off)'}`;
  const when = Updates.createdAt ? Updates.createdAt.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  return `${b} · update ${Updates.updateId.slice(0, 6)}${when ? ` (${when})` : ''}`;
}
