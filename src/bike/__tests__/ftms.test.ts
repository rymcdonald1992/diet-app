// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeBikeData, parseIndoorBikeData, toHex } from '../ftms';

const bytes = (hex: string) => hex.split(/\s+/).filter(Boolean).map((h) => parseInt(h, 16));

test('speed + cadence + power (bit 0 clear means speed is present)', () => {
  // flags 0x0044: cadence (bit 2), power (bit 6); speed 25.00 km/h, cadence 90 rpm, power 200 W
  const d = parseIndoorBikeData(bytes('44 00 C4 09 B4 00 C8 00'))!;
  assert.equal(d.flags, 0x44);
  assert.equal(d.speedKmh, 25);
  assert.equal(d.cadenceRpm, 90);
  assert.equal(d.powerW, 200);
  assert.equal(d.resistance, undefined);
  assert.equal(d.truncated, undefined);
});

test('More Data set (bit 0 = 1): no speed field, next field starts right after flags', () => {
  // flags 0x0045: more data + cadence + power; cadence 80.5 rpm (161), power 150 W
  const d = parseIndoorBikeData(bytes('45 00 A1 00 96 00'))!;
  assert.equal(d.speedKmh, undefined);
  assert.equal(d.cadenceRpm, 80.5);
  assert.equal(d.powerW, 150);
});

test('speed, cadence, distance, resistance, power (a typical QZ packet)', () => {
  // flags 0x0074: cadence, distance, resistance, power. speed 32.10, cadence 95, distance 1234 m (uint24),
  // resistance 18, power 245 W
  const d = parseIndoorBikeData(bytes('74 00 8A 0C BE 00 D2 04 00 12 00 F5 00'))!;
  assert.equal(d.speedKmh, 32.1);
  assert.equal(d.cadenceRpm, 95);
  assert.equal(d.distanceM, 1234);
  assert.equal(d.resistance, 18);
  assert.equal(d.powerW, 245);
});

test('signed values: negative resistance and power', () => {
  // flags 0x0061: more data, resistance, power; resistance -5 (FB FF), power -1 (FF FF)
  const d = parseIndoorBikeData(bytes('61 00 FB FF FF FF'))!;
  assert.equal(d.resistance, -5);
  assert.equal(d.powerW, -1);
});

test('little-endian multi-byte values', () => {
  // flags 0x0011: more data + distance; distance 0x030201 = 197121 m
  const d = parseIndoorBikeData(bytes('11 00 01 02 03'))!;
  assert.equal(d.distanceM, 0x030201);
  // speed 0x0102 = 258 -> 2.58 km/h
  assert.equal(parseIndoorBikeData(bytes('00 00 02 01'))!.speedKmh, 2.58);
});

test('every field, in spec order', () => {
  // flags 0x1FFF: every field bit set; bit 0 = 1 (More Data) means no instantaneous speed
  const d = parseIndoorBikeData(
    bytes(
      'FF 1F' + // flags
        ' E8 03' + // avg speed 10.00
        ' 78 00' + // cadence 60
        ' 64 00' + // avg cadence 50
        ' 10 27 00' + // distance 10000
        ' 0A 00' + // resistance 10
        ' 2C 01' + // power 300
        ' FA 00' + // avg power 250
        ' 64 00 58 02 0A' + // energy 100 kcal, 600/h, 10/min
        ' 8C' + // heart rate 140
        ' 4B' + // MET 7.5
        ' 3C 00' + // elapsed 60 s
        ' 2C 01', // remaining 300 s
    ),
  )!;
  assert.deepEqual(
    { ...d, flags: undefined },
    {
      flags: undefined,
      avgSpeedKmh: 10,
      cadenceRpm: 60,
      avgCadenceRpm: 50,
      distanceM: 10000,
      resistance: 10,
      powerW: 300,
      avgPowerW: 250,
      energyKcal: 100,
      energyPerHourKcal: 600,
      energyPerMinKcal: 10,
      heartRateBpm: 140,
      met: 7.5,
      elapsedS: 60,
      remainingS: 300,
    },
  );
});

test('energy "not available" markers are left out', () => {
  // flags 0x0101: more data + expended energy, all three not available
  const d = parseIndoorBikeData(bytes('01 01 FF FF FF FF FF'))!;
  assert.equal(d.energyKcal, undefined);
  assert.equal(d.energyPerHourKcal, undefined);
  assert.equal(d.energyPerMinKcal, undefined);
});

test('a short packet keeps what it could read and is marked truncated', () => {
  // flags 0x0044 promise speed, cadence and power, but only speed and half of cadence arrive
  const d = parseIndoorBikeData(bytes('44 00 C4 09 B4'))!;
  assert.equal(d.speedKmh, 25);
  assert.equal(d.cadenceRpm, undefined);
  assert.equal(d.truncated, true);
});

test('too short for flags', () => {
  assert.equal(parseIndoorBikeData([0x44]), null);
  assert.equal(parseIndoorBikeData([]), null);
});

test('hex log formatting', () => {
  assert.equal(toHex([0x44, 0x00, 0xc4, 0x09]), '44 00 C4 09');
});

test('split packets merge into the latest values', () => {
  let m = mergeBikeData({}, parseIndoorBikeData(bytes('00 00 C4 09'))!); // speed only
  m = mergeBikeData(m, parseIndoorBikeData(bytes('45 00 A1 00 96 00'))!); // cadence + power, no speed
  assert.deepEqual(m, { speedKmh: 25, cadenceRpm: 80.5, powerW: 150 });
});
