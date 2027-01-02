// Bluetooth Fitness Machine Service (FTMS, 0x1826): Indoor Bike Data (0x2AD2) parser.
// Field layout follows the FTMS spec: a 16-bit little-endian flags field says which fields follow, in this order.
// Bit 0 ("More Data") is inverted: 0 means Instantaneous Speed IS present.

export const FTMS_SERVICE = '1826';
export const INDOOR_BIKE_DATA = '2AD2';

export type IndoorBikeData = {
  flags: number;
  speedKmh?: number; // 0.01 km/h
  avgSpeedKmh?: number;
  cadenceRpm?: number; // 0.5 rpm
  avgCadenceRpm?: number;
  distanceM?: number; // uint24, metres
  resistance?: number; // sint16, unitless level as the machine reports it
  powerW?: number; // sint16, watts
  avgPowerW?: number;
  energyKcal?: number; // total, uint16 (0xFFFF = not available)
  energyPerHourKcal?: number;
  energyPerMinKcal?: number;
  heartRateBpm?: number;
  met?: number; // 0.1
  elapsedS?: number;
  remainingS?: number;
  truncated?: boolean; // the packet ended before every flagged field was read
};

export type BikeMetricKey = Exclude<keyof IndoorBikeData, 'flags' | 'truncated'>;

/** Parse one Indoor Bike Data notification. null if it's too short to hold the flags. */
export function parseIndoorBikeData(bytes: ArrayLike<number>): IndoorBikeData | null {
  if (bytes.length < 2) return null;
  const b = (i: number) => bytes[i] & 0xff;
  const flags = b(0) | (b(1) << 8);
  const out: IndoorBikeData = { flags };
  let i = 2;
  const has = (n: number) => i + n <= bytes.length;
  const u8 = () => b(i++);
  const u16 = () => {
    const v = b(i) | (b(i + 1) << 8);
    i += 2;
    return v;
  };
  const s16 = () => {
    const v = u16();
    return v & 0x8000 ? v - 0x10000 : v;
  };
  const u24 = () => {
    const v = b(i) | (b(i + 1) << 8) | (b(i + 2) << 16);
    i += 3;
    return v;
  };
  const bit = (n: number) => (flags & (1 << n)) !== 0;
  // [present?, size in bytes, read]
  const fields: [boolean, number, () => void][] = [
    [!bit(0), 2, () => (out.speedKmh = u16() / 100)],
    [bit(1), 2, () => (out.avgSpeedKmh = u16() / 100)],
    [bit(2), 2, () => (out.cadenceRpm = u16() / 2)],
    [bit(3), 2, () => (out.avgCadenceRpm = u16() / 2)],
    [bit(4), 3, () => (out.distanceM = u24())],
    [bit(5), 2, () => (out.resistance = s16())],
    [bit(6), 2, () => (out.powerW = s16())],
    [bit(7), 2, () => (out.avgPowerW = s16())],
    [
      bit(8),
      5,
      () => {
        const total = u16();
        const perHour = u16();
        const perMin = u8();
        if (total !== 0xffff) out.energyKcal = total;
        if (perHour !== 0xffff) out.energyPerHourKcal = perHour;
        if (perMin !== 0xff) out.energyPerMinKcal = perMin;
      },
    ],
    [bit(9), 1, () => (out.heartRateBpm = u8())],
    [bit(10), 1, () => (out.met = u8() / 10)],
    [bit(11), 2, () => (out.elapsedS = u16())],
    [bit(12), 2, () => (out.remainingS = u16())],
  ];
  for (const [present, size, read] of fields) {
    if (!present) continue;
    if (!has(size)) {
      out.truncated = true;
      break;
    }
    read();
  }
  return out;
}

/** "44 00 C4 09" */
export const toHex = (bytes: ArrayLike<number>) =>
  Array.from(bytes, (x) => (x & 0xff).toString(16).toUpperCase().padStart(2, '0')).join(' ');

/** Merge a packet into the latest values (split packets each carry some fields). */
export function mergeBikeData(prev: Partial<Record<BikeMetricKey, number>>, d: IndoorBikeData): Partial<Record<BikeMetricKey, number>> {
  const next = { ...prev };
  for (const [k, v] of Object.entries(d)) if (k !== 'flags' && k !== 'truncated' && typeof v === 'number') next[k as BikeMetricKey] = v;
  return next;
}
