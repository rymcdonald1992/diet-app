// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestAverage, build4x4, buildSteps, positionAt, suggestHardW, totalSec, zone } from '../intervals';
import type { Ride } from '../../types';

test('rounds of 5 s ramp, 20 s rip and a break, with no break after the last rip', () => {
  const s = buildSteps({ rounds: 3, restS: 35, warmup: false });
  assert.deepEqual(
    s.map((x) => `${x.kind}${x.sec}`),
    ['ramp5', 'rip20', 'rest35', 'ramp5', 'rip20', 'rest35', 'ramp5', 'rip20'],
  );
  assert.equal(totalSec(s), 3 * 25 + 2 * 35);
});

test('warm-up and cool-down wrap the rounds', () => {
  const s = buildSteps({ rounds: 8, restS: 35, warmup: true });
  assert.equal(s[0].kind, 'warm');
  assert.equal(s[s.length - 1].kind, 'cool');
  assert.equal(totalSec(s), 120 + 8 * 25 + 7 * 35 + 120); // 11:25
});

test('position: step, seconds left and what comes next', () => {
  const s = buildSteps({ rounds: 2, restS: 10, warmup: false });
  let p = positionAt(s, 0);
  assert.equal(p.step!.kind, 'ramp');
  assert.equal(p.left, 5);
  assert.equal(p.next!.kind, 'rip');
  p = positionAt(s, 7.5);
  assert.equal(p.step!.kind, 'rip');
  assert.equal(p.step!.round, 1);
  assert.equal(p.left, 17.5);
  p = positionAt(s, 25);
  assert.equal(p.step!.kind, 'rest');
  p = positionAt(s, 35);
  assert.equal(p.step!.kind, 'ramp');
  assert.equal(p.step!.round, 2);
  p = positionAt(s, 60);
  assert.equal(p.done, true);
  assert.equal(p.step, null);
});


test('4x4: 4 hard minutes, 3 easy between, warm-up and cool-down, with watt targets from hard watts', () => {
  const s = build4x4({ hardW: 200, warmup: true });
  assert.deepEqual(
    s.map((x) => `${x.kind}${x.sec}`),
    ['warm300', 'hard240', 'easy180', 'hard240', 'easy180', 'hard240', 'easy180', 'hard240', 'cool300'],
  );
  const hard = s[1];
  assert.deepEqual(hard.target, { rpm: [90, 100], w: [190, 210] });
  assert.deepEqual(s[2].target!.w, [80, 110]);
  assert.equal(totalSec(s), 300 + 4 * 240 + 3 * 180 + 300); // 35 min
});

test('zone: below, in, above the target', () => {
  assert.equal(zone(180, [190, 210]), -1);
  assert.equal(zone(200, [190, 210]), 0);
  assert.equal(zone(230, [190, 210]), 1);
  assert.equal(zone(undefined, [190, 210]), null);
  assert.equal(zone(200, undefined), null);
});

test('best average over a window', () => {
  assert.equal(bestAverage([100, 100, 300, 300, 100], 2), 300);
  assert.equal(bestAverage([100, 200], 3), null);
});

test('suggested hard watts: 90% of the best 4-minute power, else none', () => {
  const trace = (w: number, secs: number) => ({ p: Array(secs).fill(w), c: [], s: [], r: [] });
  const ride = (t?: Ride['trace']) => ({ trace: t }) as Ride;
  assert.equal(suggestHardW([]), null);
  assert.equal(suggestHardW([ride(trace(300, 100))]), null); // shorter than 4 minutes
  assert.equal(suggestHardW([ride(trace(200, 300)), ride(trace(250, 240))]), 225);
});
