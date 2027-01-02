// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addRide, fmtDuration, kcalFrom, newRide, onPacket, onSecond, summary, TRACE_KEEP } from '../ride';
import type { Ride } from '../../types';

const ride = (t0 = 0) => newRide(t0);

test('distance and energy add up from speed and watts over time', () => {
  let r = ride();
  const m = { speedKmh: 36, powerW: 200, cadenceRpm: 90 }; // 36 km/h = 10 m/s
  r = onPacket(r, m, 0); // first packet only sets the clock
  for (let t = 1000; t <= 10000; t += 1000) r = onPacket(r, m, t);
  assert.equal(Math.round(r.movingS), 10);
  assert.equal(Math.round(r.distanceM), 100);
  assert.equal(r.energyJ, 2000); // 200 W x 10 s
});

test('stopped pedalling (cadence, power and speed 0) is not riding time', () => {
  let r = onPacket(ride(), { cadenceRpm: 0, powerW: 0, speedKmh: 0 }, 0);
  r = onPacket(r, { cadenceRpm: 0, powerW: 0, speedKmh: 0 }, 1000);
  assert.equal(r.movingS, 0);
  assert.equal(r.distanceM, 0);
});

test('a gap over 5 seconds (dropped connection) is not counted', () => {
  let r = onPacket(ride(), { speedKmh: 36, powerW: 100, cadenceRpm: 80 }, 0);
  r = onPacket(r, { speedKmh: 36, powerW: 100, cadenceRpm: 80 }, 60_000);
  assert.equal(r.movingS, 0);
  assert.equal(r.distanceM, 0);
  r = onPacket(r, { speedKmh: 36, powerW: 100, cadenceRpm: 80 }, 61_000); // counting resumes after it
  assert.equal(Math.round(r.movingS), 1);
});

test('calories from power: about 1 kcal per kJ at 24% efficiency', () => {
  assert.equal(Math.round(kcalFrom(1_000_000)), 996); // 1000 kJ
  // An hour at 150 W is 540 kJ, about 538 kcal
  assert.equal(Math.round(kcalFrom(150 * 3600)), 538);
});

test('summary: averages over moving seconds only, calories and max power', () => {
  let r = ride(1000);
  const a = { speedKmh: 30, powerW: 100, cadenceRpm: 80, resistance: 10 };
  const b = { speedKmh: 40, powerW: 300, cadenceRpm: 100, resistance: 20 };
  r = onPacket(r, a, 1000);
  r = onPacket(r, a, 2000);
  r = onSecond(r, a, false);
  r = onPacket(r, b, 3000);
  r = onSecond(r, b, false);
  r = onSecond(r, { cadenceRpm: 0, powerW: 0, speedKmh: 0 }, false); // stopped: in the trace, not the averages
  const s = summary(r, 'x', '2027-01-02', 9000, 'QZ');
  assert.equal(s.avgPowerW, 200);
  assert.equal(s.avgCadenceRpm, 90);
  assert.equal(s.avgSpeedKmh, 35);
  assert.equal(s.maxPowerW, 300);
  assert.equal(s.movingS, 2);
  assert.equal(s.kcal, Math.round(kcalFrom(400)));
  assert.deepEqual(s.trace, { p: [100, 300, 0], c: [80, 100, 0], s: [300, 400, 0], r: [10, 20, 0] });
});

test('no power from the bike: calories and power are left empty, not 0', () => {
  let r = onPacket(ride(), { speedKmh: 20, cadenceRpm: 70 }, 0);
  r = onPacket(r, { speedKmh: 20, cadenceRpm: 70 }, 1000);
  r = onSecond(r, { speedKmh: 20, cadenceRpm: 70 }, false);
  const s = summary(r, 'x', '2027-01-02', 1000);
  assert.equal(s.kcal, null);
  assert.equal(s.avgPowerW, null);
  assert.equal(s.avgCadenceRpm, 70);
});

test('no data for 5 seconds: trace records zeros', () => {
  const r = onSecond(ride(), { speedKmh: 30, powerW: 150, cadenceRpm: 85 }, true);
  assert.deepEqual(r.trace.p, [0]);
  assert.equal(r.movingSamples, 0);
});

test('traces are kept on the newest rides only', () => {
  let rides: Ride[] = [];
  for (let i = 0; i < TRACE_KEEP + 3; i++) {
    const s = summary(onSecond(ride(), { powerW: 100, cadenceRpm: 80 }, false), String(i), '2027-01-02', 0);
    rides = addRide(rides, s);
  }
  assert.equal(rides.length, TRACE_KEEP + 3);
  assert.equal(rides.filter((x) => x.trace).length, TRACE_KEEP);
  assert.equal(rides[0].trace, undefined);
  assert.ok(rides[rides.length - 1].trace);
});

test('duration formatting', () => {
  assert.equal(fmtDuration(65), '1:05');
  assert.equal(fmtDuration(3725), '1:02:05');
});
