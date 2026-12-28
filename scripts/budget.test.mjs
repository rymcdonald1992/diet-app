// Unit tests for budget duplicates, rules and the balance check. Run: npx tsx --test scripts/budget.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { canUndo, trackBudget, undoBudget } from '../src/budgetHistory.ts';
import { applyRuleToAll as applyRule2, lourdesBack, setBudgetFor, budgetsFor, splitIncome, withCategory, setScopeRemember, monthIncome, presetIncome, setScope, monthSpend, groupReview, addCategory, allCategories, deleteCategory, moveCategory, renameCategory, acceptTxns, addImageRows, balanceStatus, monthCheck, toReview, checkBalance, cleanRow, recheck, recordUpload, ruleCategory, ruleTextFor } from '../src/budget.ts';

const amex = { id: 'a1', name: 'Amex Cobalt', card: 'Amex', kind: 'credit' };
const chq = { id: 'b1', name: 'RBC Chequing', card: 'RBC', kind: 'bank' };
const cats = ['Groceries', 'Dining', 'Other', 'Payment'];
const row = (date, merchant, amount, extra = {}, acct = amex) => cleanRow({ date, merchant, amount, card: 'RBC', category: 'Dining', pending: false, ...extra }, acct, cats);

test('validation: bad rows dropped, unknown category → Other, card comes from the account, amount to cents', () => {
  assert.equal(row('2026-12-28', 'Tim', NaN), null);
  assert.equal(row('Dec 28', 'Tim', 4), null);
  assert.equal(row('2026-12-28', '  ', 4), null);
  const r = row('2026-12-28', 'Tim Hortons', 4.567, { category: 'Coffee' });
  assert.equal(r.category, 'Other');
  assert.equal(r.card, 'Amex');
  assert.equal(r.amount, 4.57);
  assert.equal(row('2026-12-28', 'x'.repeat(100), 1).merchant.length, 80);
});

test('duplicates: same transaction twice is skipped; two identical purchases in one image both survive', () => {
  const a = row('2026-12-28', 'Tim Hortons', 4.5);
  const one = addImageRows([], [a, a], [], 't1');
  assert.deepEqual(one.result, { read: 2, added: 2, dup: 0 });
  const two = addImageRows(one.txns, [a, a], [], 't2');
  assert.deepEqual(two.result, { read: 2, added: 0, dup: 2 });
  assert.equal(two.txns.length, 2);
  // the same purchase on a different account is a different transaction
  const other = addImageRows(two.txns, [row('2026-12-28', 'Tim Hortons', 4.5, {}, chq)], [], 't3');
  assert.equal(other.result.added, 1);
});

test('duplicates: a saved row keeps the category you gave it', () => {
  const first = addImageRows([], [row('2026-12-28', 'Costco', 80)], [], 't1').txns;
  const edited = first.map((t) => ({ ...t, category: 'Groceries' }));
  const again = addImageRows(edited, [row('2026-12-28', 'Costco', 80)], [], 't2');
  assert.equal(again.txns[0].category, 'Groceries');
});

test('pending → posted: replaced, not doubled (tip changed the amount), category kept', () => {
  const pend = addImageRows([], [row('2026-12-26', 'The Keg', 100, { pending: true })], [], 't1').txns.map((t) => ({ ...t, category: 'Other' }));
  const posted = addImageRows(pend, [row('2026-12-28', 'THE KEG #123', 118)], [], 't2');
  assert.equal(posted.txns.length, 1);
  assert.equal(posted.txns[0].pending, false);
  assert.equal(posted.txns[0].amount, 118);
  assert.equal(posted.txns[0].category, 'Other');
  assert.equal(posted.result.dup, 1);
  // a pending one seen after it posted is skipped
  const late = addImageRows(posted.txns, [row('2026-12-26', 'The Keg', 100, { pending: true })], [], 't3');
  assert.equal(late.txns.length, 1);
});

test('pending → posted: a different, bigger purchase at the same place is not merged', () => {
  const pend = addImageRows([], [row('2026-12-26', 'Costco', 20, { pending: true })], [], 't1').txns;
  const res = addImageRows(pend, [row('2026-12-27', 'Costco', 250)], [], 't2');
  assert.equal(res.txns.length, 2);
});

test('rules: new uploads get the rule category; most specific rule wins', () => {
  const rules = [
    { id: 'r1', match: 'Amazon', category: 'Other' },
    { id: 'r2', match: 'Amazon Prime', category: 'Groceries' },
  ];
  assert.equal(ruleCategory('AMAZON PRIME*2X4', rules), 'Groceries');
  assert.equal(ruleCategory('Amazon.ca', rules), 'Other');
  assert.equal(ruleCategory('Walmart', rules), null);
  const res = addImageRows([], [row('2026-12-28', 'Amazon.ca', 30)], rules, 't');
  assert.equal(res.txns[0].category, 'Other');
  assert.equal(ruleTextFor('TIM HORTONS #1234 TORONTO'), 'TIM HORTONS');
});

test('upload record: per account, adds up within a day', () => {
  let u = recordUpload({}, '2026-12-28', 'a1', 2, 5, 'x');
  u = recordUpload(u, '2026-12-28', 'b1', 1, 0, 'y');
  assert.deepEqual(u['2026-12-28'].accounts, ['a1', 'b1']);
  assert.equal(u['2026-12-28'].files, 3);
});

test('balance check: first upload sets the start so it matches; a missing transaction shows as a gap', () => {
  const t1 = addImageRows([], [row('2026-12-20', 'A', 50), row('2026-12-22', 'B', 25)], [], 't1').txns;
  let acct = checkBalance(amex, t1, 1075, '2026-12-20', '2026-12-22T12:00:00Z');
  assert.deepEqual(acct.opening, { date: '2026-12-19', balance: 1000 });
  assert.equal(balanceStatus(acct.lastCheck).ok, true);
  // later the app says 1155, but only a $30 purchase was uploaded: $50 missing
  const t2 = addImageRows(t1, [row('2026-12-27', 'C', 30)], [], 't2').txns;
  acct = checkBalance(acct, t2, 1155, '2026-12-27', '2026-12-28T12:00:00Z');
  assert.equal(balanceStatus(acct.lastCheck).ok, false);
  assert.equal(balanceStatus(acct.lastCheck).gap, 50);
  // uploading the missing one fixes it
  const t3 = addImageRows(t2, [row('2026-12-26', 'D', 50)], [], 't3').txns;
  assert.equal(balanceStatus(recheck(acct, t3).lastCheck).ok, true);
});

test('balance check: payments lower a card; bank accounts go the other way; pending can be left out', () => {
  const t = addImageRows([], [row('2026-12-20', 'Payment', -200, { category: 'Payment' }), row('2026-12-21', 'Shell', 60, { pending: true })], [], 't').txns;
  const card = checkBalance({ ...amex, opening: { date: '2026-12-19', balance: 500 } }, t, 300, null, 'x');
  assert.equal(card.lastCheck.expected, 360);
  assert.equal(card.lastCheck.expectedPosted, 300);
  assert.match(balanceStatus(card.lastCheck).note, /pending/);
  const bt = addImageRows([], [row('2026-12-20', 'Groceries', 100, {}, chq), row('2026-12-21', 'Pay', -2000, {}, chq)], [], 't').txns;
  const bank = checkBalance({ ...chq, opening: { date: '2026-12-19', balance: 1000 } }, bt, 2900, null, 'x');
  assert.equal(bank.lastCheck.expected, 2900);
});

test('review: new uploads start unreviewed; accepting clears them; a re-upload does not bring them back', () => {
  const t = addImageRows([], [row('2026-12-28', 'A', 5), row('2026-12-27', 'B', 6)], [], 't').txns;
  assert.equal(toReview(t).length, 2);
  assert.equal(toReview(t)[0].merchant, 'B'); // oldest first
  const all = new Set(t.map((x) => x.id));
  assert.equal(toReview(acceptTxns(t, all)).length, 2); // can't accept before Personal/Business is picked
  const ok = acceptTxns(setScope(t, all, 'personal'), all);
  assert.equal(toReview(ok).length, 0);
  assert.equal(toReview(addImageRows(ok, [row('2026-12-28', 'A', 5)], [], 't2').txns).length, 0);
});

test('review: a pending charge you accepted that posts for a different amount needs reviewing again', () => {
  const p = acceptTxns(addImageRows([], [row('2026-12-26', 'Keg', 100, { pending: true })], [], 't').txns, new Set(['x']));
  const accepted = p.map((x) => ({ ...x, reviewed: true, scope: 'business' }));
  assert.equal(toReview(addImageRows(accepted, [row('2026-12-27', 'Keg', 100)], [], 't2').txns).length, 0);
  assert.equal(toReview(addImageRows(accepted, [row('2026-12-27', 'Keg', 120)], [], 't2').txns).length, 1);
});

test('month check: a full month passes; a gap, a missing start or a missing end is flagged', () => {
  const days = (list) => addImageRows([], list.map((d, i) => row(`2026-12-${String(d).padStart(2, '0')}`, `M${i}`, 10)), [], 't').txns;
  const full = days([1, 3, 4, 6, 8, 9, 11, 13, 14, 16, 18, 19, 21, 23, 25, 27, 29, 31]);
  assert.equal(monthCheck(full, 'a1', '2026-12', '2027-01-05').ok, true);
  const gap = days([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31]);
  assert.match(monthCheck(gap, 'a1', '2026-12', '2027-01-05').issues.join(), /between Dec 10 and Dec 20/);
  const late = days([12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31]);
  assert.match(monthCheck(late, 'a1', '2026-12', '2027-01-05').issues.join(), /Nothing before Dec 12/);
  const early = days([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
  assert.match(monthCheck(early, 'a1', '2026-12', '2027-01-05').issues.join(), /Nothing after Dec 18: the end of the month/);
  // current month: judged up to today
  assert.equal(monthCheck(early, 'a1', '2026-12', '2026-12-20').ok, true);
  assert.equal(monthCheck([], 'a1', '2026-12', '2026-12-20').ok, false);
});

test('category editor: rename follows transactions, rules and budget; delete moves to Other; fixed ones stay', () => {
  const base = {
    budget_settings: { budgets: { Dining: 300 }, categories: [] },
    budget_transactions: addImageRows([], [row('2026-12-28', 'Keg', 50)], [], 't').txns, // Dining
    budget_rules: [{ id: 'r', match: 'Keg', category: 'Dining' }],
  };
  const r = renameCategory(base, 'Dining', 'Restaurants');
  assert.equal(r.budget_transactions[0].category, 'Restaurants');
  assert.equal(r.budget_rules[0].category, 'Restaurants');
  assert.deepEqual(r.budget_settings.budgets, { Restaurants: 300 });
  assert.ok(allCategories(r.budget_settings).includes('Restaurants'));
  assert.ok(!allCategories(r.budget_settings).includes('Dining'));
  assert.equal(renameCategory(base, 'Dining', 'groceries'), base); // name taken
  assert.equal(renameCategory(base, 'Other', 'Misc'), base); // fixed
  const del = deleteCategory(r, 'Restaurants');
  assert.equal(del.budget_transactions[0].category, 'Other');
  assert.equal(del.budget_rules[0].category, 'Other');
  assert.deepEqual(del.budget_settings.budgets, {});
  assert.equal(deleteCategory(base, 'Payment'), base);
  const added = addCategory(base, 'Kids');
  const list = allCategories(added.budget_settings);
  assert.equal(list[list.length - 7], 'Kids'); // before Other, the two income categories and Payment
  assert.equal(list.at(-1), 'Payment');
  const moved = moveCategory(added, 'Kids', -1);
  assert.equal(allCategories(moved.budget_settings).indexOf('Kids'), list.indexOf('Kids') - 1);
});

test('review groups: similar merchant names grouped, biggest first; accepted ones left out', () => {
  const t = addImageRows(
    [],
    [
      row('2026-12-01', 'TIM HORTONS #1234', 4.5),
      row('2026-12-03', 'Tim Hortons 0877', 3.25, { category: 'Other' }),
      row('2026-12-05', 'TIM HORTONS #1234 TORONTO ON', 6),
      row('2026-12-02', 'Costco Wholesale', 120, { category: 'Groceries' }),
      row('2026-12-04', 'Netflix', 17),
    ],
    [],
    't',
  ).txns;
  const g = groupReview(t);
  assert.equal(g[0].txns.length, 3);
  assert.equal(g[0].name, 'TIM HORTONS');
  assert.equal(g[0].total, 13.75);
  assert.equal(g[0].category, 'Dining'); // most common
  assert.deepEqual(g.slice(1).map((x) => x.txns[0].merchant), ['Costco Wholesale', 'Netflix']); // one-offs oldest first
  const gid = new Set(g[0].txns.map((x) => x.id));
  const after = acceptTxns(setScope(t, gid, 'business'), gid);
  assert.equal(groupReview(after).length, 2);
});

test('personal/business: accepted before it existed comes back; rules and accounts can set it; totals split', () => {
  const old = addImageRows([], [row('2026-12-10', 'Staples', 40)], [], 't').txns.map((x) => ({ ...x, reviewed: true })); // no scope
  assert.equal(toReview(old).length, 1);
  const rules = [{ id: 'r', match: 'Staples', category: 'Other', scope: 'business' }];
  const ruled = addImageRows([], [row('2026-12-10', 'STAPLES #44', 40)], rules, 't').txns;
  assert.equal(ruled[0].scope, 'business');
  const fromAcct = cleanRow({ date: '2026-12-10', merchant: 'X', amount: 1, category: 'Other' }, { ...amex, scope: 'business' }, cats);
  assert.equal(fromAcct.scope, 'business');
  const mixed = setScope(addImageRows([], [row('2026-12-10', 'A', 10), row('2026-12-11', 'B', 25)], [], 't').txns, new Set(), 'personal');
  const both = [{ ...mixed[0], scope: 'personal' }, { ...mixed[1], scope: 'business' }];
  assert.equal(monthSpend(both, '2026-12', undefined, 'personal').total, 10);
  assert.equal(monthSpend(both, '2026-12', undefined, 'business').total, 25);
  assert.equal(monthSpend(both, '2026-12').total, 35);
  // a pending charge you marked keeps its scope when it posts
  const pend = addImageRows([], [row('2026-12-20', 'Keg', 80, { pending: true })], [], 't').txns.map((x) => ({ ...x, scope: 'business' }));
  assert.equal(addImageRows(pend, [row('2026-12-21', 'Keg', 95)], [], 't2').txns[0].scope, 'business');
});

test('income: money into RBC chequing starts as Business income (still to review); not counted as spending', () => {
  const rbc = { id: 'r1', name: 'RBC Chequing', card: 'RBC', kind: 'bank' };
  const dep = cleanRow({ date: '2026-12-15', merchant: 'E-transfer from client', amount: -2500, category: 'Other' }, rbc, cats);
  assert.equal(dep.category, 'Business income');
  assert.equal(dep.scope, 'business');
  const added = addImageRows([], [dep, row('2026-12-16', 'Staples', 40, { scope: 'business' }, rbc)], [], 't').txns;
  assert.equal(toReview(added).length, 2); // not auto-accepted
  assert.equal(monthIncome(added, '2026-12', 'business'), 2500);
  assert.equal(monthSpend(added, '2026-12').total, 40);
  // a payment to a card from chequing is not income; Amex refunds are not income; "Not income" turns it off
  assert.equal(cleanRow({ date: '2026-12-15', merchant: 'Amex payment', amount: -500, category: 'Payment' }, rbc, cats).category, 'Payment');
  assert.equal(cleanRow({ date: '2026-12-15', merchant: 'Refund', amount: -20, category: 'Shopping' }, amex, [...cats, 'Shopping']).category, 'Shopping');
  assert.equal(cleanRow({ date: '2026-12-15', merchant: 'Dep', amount: -20, category: 'Other' }, { ...rbc, moneyIn: 'none' }, cats).category, 'Other');
  // already uploaded deposits waiting for review get it once
  const waiting = [{ id: 'x', date: '2026-12-01', merchant: 'Deposit', amount: -100, card: 'RBC', account: 'r1', category: 'Other', pending: false, created_at: '' }];
  assert.equal(presetIncome(waiting, [rbc])[0].category, 'Business income');
});

test('rules remember Personal/Business: marking one updates the rule and other unmarked matches', () => {
  const rules = [{ id: 'r', match: 'Staples', category: 'Other' }];
  const t = addImageRows([], [row('2026-12-01', 'STAPLES #1', 10), row('2026-12-02', 'Staples 22', 20), row('2026-12-03', 'Costco', 30)], rules, 't').txns;
  const d = setScopeRemember({ budget_transactions: t, budget_rules: rules }, new Set([t[0].id]), 'business');
  assert.equal(d.budget_rules[0].scope, 'business');
  assert.deepEqual(d.budget_transactions.map((x) => x.scope), ['business', 'business', undefined]);
  // and later uploads get it from the rule
  const later = addImageRows(d.budget_transactions, [row('2026-12-09', 'STAPLES #9', 5)], d.budget_rules, 't2').txns;
  assert.equal(later.at(-1).scope, 'business');
  // no matching rule: only the one you marked
  const solo = setScopeRemember({ budget_transactions: t, budget_rules: [] }, new Set([t[2].id]), 'personal');
  assert.deepEqual(solo.budget_transactions.map((x) => x.scope), [undefined, undefined, 'personal']);
});

test('undo: takes back the last budget change, one step at a time', () => {
  const base = { budget_transactions: [], budget_rules: [], budget_settings: { budgets: {}, categories: [] }, budget_accounts: [], budget_uploads: {} };
  let data = { ...base, water: {} };
  const update = (fn) => {
    data = fn(data);
    trackBudget(data);
  };
  trackBudget(data);
  assert.equal(canUndo(), false);
  update((d) => ({ ...d, budget_rules: [{ id: '1', match: 'a', category: 'Other' }] }));
  update((d) => ({ ...d, budget_rules: [...d.budget_rules, { id: '2', match: 'b', category: 'Other' }] }));
  update((d) => ({ ...d, water: { x: 1 } })); // not budget: not an undo step
  assert.equal(canUndo(), true);
  undoBudget(update);
  assert.equal(data.budget_rules.length, 1);
  assert.deepEqual(data.water, { x: 1 }); // diet data untouched
  undoBudget(update);
  assert.equal(data.budget_rules.length, 0);
  assert.equal(canUndo(), false);
});

test('income split: old "Income" goes back to review as Business or Personal income; picking one sets the scope', () => {
  const d = splitIncome({
    budget_transactions: [
      { id: 'a', date: '2026-12-01', merchant: 'Client', amount: -900, card: 'RBC', account: 'r1', category: 'Income', pending: false, created_at: '', reviewed: true, scope: 'business' },
      { id: 'b', date: '2026-12-02', merchant: 'Gift', amount: -50, card: 'RBC', account: 'r1', category: 'Income', pending: false, created_at: '', reviewed: true, scope: 'personal' },
      { id: 'c', date: '2026-12-03', merchant: 'Keg', amount: 40, card: 'Amex', account: 'a1', category: 'Dining', pending: false, created_at: '', reviewed: true, scope: 'personal' },
    ],
    budget_rules: [{ id: 'r', match: 'Client', category: 'Income' }],
    budget_settings: { budgets: { Income: 5 }, categories: ['Income'], order: ['Dining', 'Income', 'Other'] },
  });
  assert.deepEqual(d.budget_transactions.map((t) => t.category), ['Business income', 'Personal income', 'Dining']);
  assert.deepEqual(toReview(d.budget_transactions).map((t) => t.id), ['a', 'b']);
  assert.equal(d.budget_rules[0].category, 'Business income');
  assert.ok(!allCategories(d.budget_settings).includes('Income'));
  assert.deepEqual(d.budget_settings.budgets, {});
  assert.equal(monthIncome(d.budget_transactions, '2026-12', 'business'), 900);
  assert.equal(monthIncome(d.budget_transactions, '2026-12', 'personal'), 50);
  assert.equal(withCategory(d.budget_transactions[2], 'Personal income').scope, 'personal');
  assert.equal(withCategory(d.budget_transactions[0], 'Personal income').scope, 'personal');
});

test('rentals: Lourdes and New Street are their own scopes with their own budgets; Lourdes items go back to review', () => {
  const t = addImageRows([], [row('2026-12-01', 'Lourdes condo fees', 300), row('2026-12-02', 'Home Depot', 80), row('2026-12-03', 'Rent e-transfer', -1800)], [], 't').txns;
  const marked = t.map((x) => ({ ...x, reviewed: true, scope: 'business' }));
  const back = lourdesBack(marked);
  assert.deepEqual(toReview(back).map((x) => x.merchant), ['Lourdes condo fees']);
  assert.equal(back[0].scope, undefined);
  const placed = [{ ...marked[0], scope: 'lourdes' }, { ...marked[1], scope: 'newstreet' }, { ...withCategory(marked[2], 'Rental income'), scope: 'newstreet' }];
  assert.equal(monthSpend(placed, '2026-12', undefined, 'lourdes').total, 300);
  assert.equal(monthSpend(placed, '2026-12', undefined, 'newstreet').total, 80);
  assert.equal(monthIncome(placed, '2026-12', 'newstreet'), 1800);
  assert.equal(withCategory(marked[2], 'Rental income').scope, undefined); // a business item made Rental income needs a rental picked
  let st = setBudgetFor({ budgets: {}, categories: [] }, 'lourdes', 'Home', 250);
  st = setBudgetFor(st, 'personal', 'Home', 100);
  assert.equal(budgetsFor(st, 'lourdes').Home, 250);
  assert.equal(budgetsFor(st, 'newstreet').Home, undefined);
  assert.equal(budgetsFor(st, 'personal').Home, 100);
});

test('Lourdes income: a rule to Lourdes income also marks Lourdes, now and in future uploads', () => {
  const rbc = { id: 'r1', name: 'RBC Chequing', card: 'RBC', kind: 'bank' };
  const rule = { id: 'x', match: 'Tenant A', category: 'Lourdes income' };
  const t = addImageRows([], [cleanRow({ date: '2026-12-01', merchant: 'E-transfer from TENANT A', amount: -950, category: 'Other' }, rbc, cats)], [], 't').txns;
  assert.equal(t[0].category, 'Business income');
  const fixed = applyRule2(t, rule);
  assert.deepEqual([fixed[0].category, fixed[0].scope], ['Lourdes income', 'lourdes']);
  const later = addImageRows(fixed, [cleanRow({ date: '2026-12-15', merchant: 'Interac e-Transfer Tenant A', amount: -950, category: 'Other' }, rbc, cats)], [rule], 't2').txns;
  assert.deepEqual([later.at(-1).category, later.at(-1).scope], ['Lourdes income', 'lourdes']);
  assert.equal(monthIncome(later, '2026-12', 'lourdes'), 1900);
});
