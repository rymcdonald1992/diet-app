// Unit tests for the budget lock rule. Run: npx tsx --test scripts/budgetLock.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { budgetLockFor, budgetLockState, completeDays, torontoNow } from '../src/budgetLock.ts';

const at = (ymd, hm) => {
  const [h, m] = hm.split(':').map(Number);
  return { ymd, mins: h * 60 + m };
};
const up = (...days) => Object.fromEntries(days.map((d) => [d, { ymd: d, uploaded_at: '', files: 1, added: 1 }]));

test('uploaded today → unlocked, even after 6:30 pm and after a missed yesterday', () => {
  assert.equal(budgetLockState(up('2026-12-28'), at('2026-12-28', '20:00')).status, 'uploaded');
  assert.equal(budgetLockState(up('2026-12-20', '2026-12-28'), at('2026-12-28', '09:00')).status, 'uploaded');
  assert.equal(budgetLockState(up('2026-12-28'), at('2026-12-28', '09:00')).pill, 'Uploaded today');
});

test('past 6:30 pm with no upload today → locked', () => {
  assert.equal(budgetLockState(up('2026-12-27'), at('2026-12-28', '18:30')).status, 'locked');
  assert.equal(budgetLockState(up('2026-12-27'), at('2026-12-28', '23:59')).status, 'locked');
  assert.equal(budgetLockState({}, at('2026-12-28', '18:30')).status, 'locked'); // first-ever day too
  assert.equal(budgetLockState(up('2026-12-27'), at('2026-12-28', '18:29')).status, 'due');
});

test('missed yesterday → locked from the morning, until today is uploaded', () => {
  assert.equal(budgetLockState(up('2026-12-26'), at('2026-12-28', '00:00')).status, 'locked');
  assert.equal(budgetLockState(up('2026-12-26'), at('2026-12-28', '08:00')).status, 'locked');
  assert.match(budgetLockState(up('2026-12-26'), at('2026-12-28', '08:00')).reason, /Yesterday/);
  // across a month and a year boundary
  assert.equal(budgetLockState(up('2026-12-30'), at('2027-01-01', '07:00')).status, 'locked');
  assert.equal(budgetLockState(up('2026-12-31'), at('2027-01-01', '07:00')).status, 'due');
});

test('first-ever use before 6:30 pm → unlocked, due by 6:30 pm', () => {
  const s = budgetLockState({}, at('2026-12-28', '10:00'));
  assert.equal(s.status, 'due');
  assert.equal(s.pill, 'Due by 6:30 pm');
});

test('uploaded yesterday, before 6:30 pm today → due', () => {
  assert.equal(budgetLockState(up('2026-12-27'), at('2026-12-28', '12:00')).status, 'due');
});

test('Toronto time, not UTC', () => {
  // 2026-12-29 03:00 UTC is still Dec 28, 10:00 pm in Toronto (UTC−5 in winter)
  assert.deepEqual(torontoNow(new Date('2026-12-29T03:00:00Z')), { ymd: '2026-12-28', mins: 22 * 60 });
  // summer: UTC−4. 2026-07-01 22:29 UTC = 6:29 pm Toronto
  assert.deepEqual(torontoNow(new Date('2026-07-01T22:29:00Z')), { ymd: '2026-07-01', mins: 18 * 60 + 29 });
});

const accts = [
  { id: 'amex', name: 'Amex Cobalt', added: '2026-12-01' },
  { id: 'rbc', name: 'RBC Chequing', added: '2026-12-01' },
  { id: 'ws', name: 'Wealthsimple', added: '2026-12-28' },
];
const rec = (ymd, ...ids) => ({ ymd, uploaded_at: '', files: 1, added: 1, accounts: ids });

test('every account: a day counts only when all accounts are uploaded', () => {
  const ups = { '2026-12-28': rec('2026-12-28', 'amex', 'rbc') };
  const s = budgetLockFor(ups, accts, at('2026-12-28', '19:00'));
  assert.equal(s.status, 'locked');
  assert.match(s.reason, /Still to upload: Wealthsimple/);
  const all = { '2026-12-28': rec('2026-12-28', 'amex', 'rbc', 'ws') };
  assert.equal(budgetLockFor(all, accts, at('2026-12-28', '19:00')).status, 'uploaded');
});

test('every account: one account missed yesterday carries over to this morning', () => {
  const ups = { '2026-12-27': rec('2026-12-27', 'amex'), '2026-12-26': rec('2026-12-26', 'amex', 'rbc') };
  assert.equal(budgetLockFor(ups, accts.slice(0, 2), at('2026-12-28', '08:00')).status, 'locked');
});

test('every account: an account added today is not owed for earlier days', () => {
  const ups = { '2026-12-27': rec('2026-12-27', 'amex', 'rbc') };
  assert.deepEqual(Object.keys(completeDays(ups, accts)), ['2026-12-27']);
  assert.equal(budgetLockFor(ups, accts, at('2026-12-28', '08:00')).status, 'due');
});
