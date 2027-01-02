// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSteps, positionAt, totalSec } from '../intervals';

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
