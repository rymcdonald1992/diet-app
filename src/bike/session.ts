// One Bluetooth session with an FTMS bike (here: QZ on the iPhone rebroadcasting the Echelon EX5). Kept outside
// the screen so a ride survives switching tabs; later phases (timer, distance, history) can subscribe to it too.
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { setRideActive } from '../rideState';
import { BikeMetricKey, FTMS_SERVICE, INDOOR_BIKE_DATA, mergeBikeData, parseIndoorBikeData, toHex } from './ftms';
import { isMoving, newRide, onPacket, onSecond, RideRec } from './ride';

type BM = typeof import('react-native-ble-manager').default;

export type Device = { id: string; name: string; rssi: number };
export type Phase = 'idle' | 'scanning' | 'connecting' | 'connected' | 'dropped';
export type BtState = 'unknown' | 'on' | 'off' | 'unauthorized' | 'unsupported' | 'resetting';

export type BikeState = {
  phase: Phase;
  bt: BtState;
  devices: Device[];
  scanned: boolean; // a scan finished (so an empty list means "nothing found")
  device: Device | null;
  metrics: Partial<Record<BikeMetricKey, number>>;
  lastDataAt: number | null;
  connectedAt: number | null;
  stale: boolean; // connected but no data for 5 seconds
  error: string | null;
  log: string[]; // newest last
  ride: RideRec | null; // the ride in progress: starts on the first pedal stroke, kept through a dropped connection until saved or discarded
};

export const NO_DATA_MS = 5000;
const LOG_MAX = 300;
const KEEP_AWAKE = 'bike-ride';

let state: BikeState = {
  phase: 'idle',
  bt: 'unknown',
  devices: [],
  scanned: false,
  device: null,
  metrics: {},
  lastDataAt: null,
  connectedAt: null,
  stale: false,
  error: null,
  log: [],
  ride: null,
};
const listeners = new Set<() => void>();
function set(p: Partial<BikeState>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}
export const getBike = () => state;
export function useBike(): BikeState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

const stamp = () => new Date().toTimeString().slice(0, 8);
function log(line: string) {
  const next = [...state.log, `${stamp()} ${line}`];
  set({ log: next.length > LOG_MAX ? next.slice(next.length - LOG_MAX) : next });
}
export const clearLog = () => set({ log: [] });

let bm: BM | null = null;
let subs: { remove: () => void }[] = [];
let watchdog: ReturnType<typeof setInterval> | null = null;
let userDisconnect = false;

/** Load and start the Bluetooth library (only when the Bike tab first needs it). */
async function manager(): Promise<BM | null> {
  if (Platform.OS === 'web') {
    set({ bt: 'unsupported', error: 'Bluetooth bikes work in the iPad / iPhone app, not in a browser.' });
    return null;
  }
  if (bm) return bm;
  const m = (await import('react-native-ble-manager')).default;
  await m.start({ showAlert: false });
  subs = [
    m.onDidUpdateState((e) => set({ bt: e.state as BtState })),
    m.onDiscoverPeripheral((p) => {
      const name = p.name || p.advertising?.localName || 'Unnamed device';
      const others = state.devices.filter((d) => d.id !== p.id);
      set({ devices: [...others, { id: p.id, name, rssi: p.rssi }].sort((a, b) => b.rssi - a.rssi) });
    }),
    m.onStopScan(() => {
      if (state.phase === 'scanning') set({ phase: 'idle', scanned: true });
    }),
    m.onDisconnectPeripheral((e) => {
      if (!state.device || e.peripheral !== state.device.id) return;
      const dropped = !userDisconnect;
      log(dropped ? 'Connection dropped' : 'Disconnected');
      endRide(dropped ? 'dropped' : 'idle');
    }),
    m.onDidUpdateValueForCharacteristic((e) => {
      if (!e.characteristic.toLowerCase().includes(INDOOR_BIKE_DATA.toLowerCase())) return;
      const bytes = e.value;
      const d = parseIndoorBikeData(bytes);
      log(`${INDOOR_BIKE_DATA} ${toHex(bytes)}${d?.truncated ? ' (short)' : ''}${d ? '' : ' (too short)'}`);
      if (!d) return;
      const metrics = mergeBikeData(state.metrics, d);
      const now = Date.now();
      let ride = state.ride;
      if (!ride && isMoving(metrics)) {
        ride = newRide(now);
        log('Ride started');
      }
      set({ metrics, lastDataAt: now, stale: false, ride: ride ? onPacket(ride, metrics, now) : null });
    }),
  ];
  bm = m;
  try {
    const s = (await m.checkState()) as BtState;
    set({ bt: s });
  } catch {}
  return m;
}

/** Read Bluetooth's state (on / off / permission) without scanning. */
export async function checkBluetooth() {
  const m = await manager();
  if (!m) return;
  try {
    set({ bt: (await m.checkState()) as BtState });
  } catch {}
}

export async function scan() {
  const m = await manager();
  if (!m) return;
  const bt = (await m.checkState().catch(() => state.bt)) as BtState;
  set({ bt });
  if (bt !== 'on' && bt !== 'unknown') return; // the screen explains off / permission denied
  set({ phase: 'scanning', devices: [], scanned: false, error: null });
  log(`Scanning for Fitness Machine service 0x${FTMS_SERVICE}…`);
  try {
    await m.scan({ serviceUUIDs: [FTMS_SERVICE], seconds: 10, allowDuplicates: false });
  } catch (e) {
    set({ phase: 'idle', scanned: true, error: msg(e) });
    log(`Scan failed: ${msg(e)}`);
  }
}

export async function stopScan() {
  if (bm && state.phase === 'scanning') await bm.stopScan().catch(() => {});
}

export async function connect(d: Device) {
  const m = await manager();
  if (!m) return;
  await stopScan();
  userDisconnect = false;
  set({ phase: 'connecting', device: d, error: null, metrics: {}, lastDataAt: null, stale: false });
  log(`Connecting to ${d.name} (${d.id})…`);
  try {
    await m.connect(d.id);
    await m.retrieveServices(d.id);
    await m.startNotification(d.id, FTMS_SERVICE, INDOOR_BIKE_DATA);
    log(`Connected. Subscribed to Indoor Bike Data 0x${INDOOR_BIKE_DATA}.`);
    set({ phase: 'connected', connectedAt: Date.now() });
    setRideActive(true);
    activateKeepAwakeAsync(KEEP_AWAKE).catch(() => {});
    if (watchdog) clearInterval(watchdog);
    watchdog = setInterval(() => {
      const since = state.lastDataAt ?? state.connectedAt ?? Date.now();
      const stale = Date.now() - since > NO_DATA_MS;
      if (stale !== state.stale) {
        set({ stale });
        if (stale) log('No data for 5 seconds');
      }
      if (state.ride) set({ ride: onSecond(state.ride, state.metrics, stale) });
    }, 1000);
  } catch (e) {
    log(`Couldn’t connect: ${msg(e)}`);
    m.disconnect(d.id).catch(() => {});
    set({ phase: 'idle', error: `Couldn’t connect to ${d.name}: ${msg(e)}` });
  }
}

export async function disconnect() {
  const d = state.device;
  userDisconnect = true;
  if (bm && d) {
    await bm.stopNotification(d.id, FTMS_SERVICE, INDOOR_BIKE_DATA).catch(() => {});
    await bm.disconnect(d.id).catch(() => {});
  }
  endRide('idle');
}

function endRide(phase: Phase) {
  if (watchdog) clearInterval(watchdog);
  watchdog = null;
  setRideActive(false);
  deactivateKeepAwake(KEEP_AWAKE).catch(() => {});
  set({ phase, stale: false, ...(phase === 'idle' ? { device: null } : {}) });
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The ride so far, for saving; clears it. */
export function takeRide(): { ride: RideRec; device?: string } | null {
  const r = state.ride;
  if (!r) return null;
  set({ ride: null });
  return { ride: r, device: state.device?.name };
}

export const discardRide = () => set({ ride: null });

/** For tearing down in tests / hot reload. */
export function _reset() {
  subs.forEach((s) => s.remove());
  subs = [];
  bm = null;
}
