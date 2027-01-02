// Whether a bike ride is connected right now. Lives outside src/bike so the app shell can check it without loading
// the bike code: in-app lockouts wait while a ride is active and come back as normal once it ends.
import { useSyncExternalStore } from 'react';

let active = false;
const listeners = new Set<() => void>();

export function setRideActive(on: boolean) {
  if (active === on) return;
  active = on;
  listeners.forEach((l) => l());
}

export const isRideActive = () => active;

export function useRideActive(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => active,
  );
}
