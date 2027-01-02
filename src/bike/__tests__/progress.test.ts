// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fourSeries, isRecord, kcalSeries, ripAvgSeries, ripSeries } from '../progress';
import type { Ride } from '../../types';

const base = { startedAt: 0, endedAt: 0, movingS: 600, distanceM: 0, kcal: 100, avgPowerW: 100, maxPowerW: 100, avgCadenceRpm: 80, avgSpeedKmh: 25 };
const rip = (id: string, peaks: number[]): Ride => ({ ...base, id, date: `2027-01-0${id}`, hiit: { kind: 'rip', rounds: peaks.length, restS: 35, rips: peaks.map((p, i) => ({ round: i + 1, peakW: p, avgW: p - 50, avgRpm: 110 })) } });
const four = (id: string, avgs: (number | null)[]): Ride => ({ ...base, id, date: `2027-01-0${id}`, hiit: { kind: '4x4', rounds: 4, restS: 180, rips: avgs.map((a, i) => ({ round: i + 1, avgW: a, peakW: null, avgRpm: 95 })) } });
const kcal = (id: string, k: number, secs: number): Ride => ({ ...base, id, date: `2027-01-0${id}`, hiit: { kind: 'kcal', rounds: 0, restS: 0, rips: [], kcal: k, secs } });

test('rip: best peak per session, record = highest', () => {
  const s = ripSeries([rip('1', [500, 612, 580]), rip('2', [550, 590])]);
  assert.deepEqual(s.points.map((p) => p.value), [612, 590]);
  assert.equal(s.best!.value, 612);
  assert.equal(isRecord(s, 620), true);
  assert.equal(isRecord(s, 612), false);
});

test('rip: average watts across the rips of each session', () => {
  const s = ripAvgSeries([rip('1', [500, 612, 580]), rip('2', [600, 640])]); // avgW is peak - 50
  assert.deepEqual(s.points.map((p) => p.value), [514, 570]);
  assert.equal(s.best!.value, 570);
});

test('4x4: average of the hard rounds, ignoring rounds without watts', () => {
  const s = fourSeries([four('1', [200, 210, null, 190]), four('2', [215, 215, 215, 215])]);
  assert.deepEqual(s.points.map((p) => p.value), [200, 215]);
  assert.equal(s.best!.value, 215);
});

test('300 calories: fastest finished ride, lower is better; unfinished rides left out', () => {
  const s = kcalSeries([kcal('1', 300, 1900), kcal('2', 240, 1200), kcal('3', 305, 1750)]);
  assert.deepEqual(s.points.map((p) => p.value), [1900, 1750]);
  assert.equal(s.best!.value, 1750);
  assert.equal(isRecord(s, 1700), true);
  assert.equal(isRecord(s, 1800), false);
});

test('no earlier sessions: nothing to beat, so no record', () => {
  assert.equal(isRecord(ripSeries([]), 700), false);
});
