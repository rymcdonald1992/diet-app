// Budget: transactions read from your accounts' screenshots, monthly spending by category against budgets,
// rules that classify similar transactions, and duplicate screening.
import { BalanceCheck, BudgetAccount, BudgetCard, BudgetRule, BudgetScope, BudgetSettings, BudgetTxn, BudgetUpload } from './types';

export const BASE_CATEGORIES = [
  'Groceries',
  'Dining',
  'Gas & transport',
  'Shopping',
  'Bills & subscriptions',
  'Health',
  'Entertainment',
  'Travel',
  'Home',
  'Other',
  'Business income',
  'Personal income',
  'Lourdes income',
  'Rental income',
  'Payment',
] as const;
/** Not spending: money coming in, and payments to a card or between your own accounts. Always last, in this order. */
export const NON_SPEND = ['Business income', 'Personal income', 'Lourdes income', 'Rental income', 'Payment'];
export const INCOME_CATEGORIES = ['Business income', 'Personal income', 'Lourdes income', 'Rental income'];
export const isIncomeCat = (c: string) => INCOME_CATEGORIES.includes(c);

/** Where a transaction belongs: personal, business, or one of the two rentals. */
export const SCOPES: BudgetScope[] = ['personal', 'business', 'lourdes', 'newstreet'];
export const SCOPE_LABEL: Record<BudgetScope, string> = { personal: 'Personal', business: 'Business', lourdes: 'Lourdes', newstreet: 'New Street' };
export const SCOPE_EMOJI: Record<BudgetScope, string> = { personal: '🏠', business: '💼', lourdes: '🏘️', newstreet: '🏡' };
export const SCOPE_COLOR: Record<BudgetScope, string> = { personal: '#2563EB', business: '#7C3AED', lourdes: '#0D9488', newstreet: '#EA580C' };
export const isRental = (sc?: BudgetScope) => sc === 'lourdes' || sc === 'newstreet';

/** The income category for money coming in to a scope. */
export const INCOME_CATS: Record<BudgetScope, string> = { business: 'Business income', personal: 'Personal income', lourdes: 'Lourdes income', newstreet: 'Rental income' };
/** The scope an income category fixes (Rental income doesn't: it could be either rental), or null. */
export const incomeScopeOf = (category: string): BudgetScope | null =>
  category === 'Business income' ? 'business' : category === 'Personal income' ? 'personal' : category === 'Lourdes income' ? 'lourdes' : null;

/** Set a transaction's category; Business/Personal income also sets the scope, Rental income needs a rental. */
export function withCategory(t: BudgetTxn, category: string): BudgetTxn {
  const sc = incomeScopeOf(category);
  if (sc) return { ...t, category, scope: sc };
  if (category === 'Rental income' && !isRental(t.scope)) {
    const { scope: _drop, ...rest } = t;
    void _drop;
    return { ...rest, category };
  }
  return { ...t, category };
}

/**
 * One-time: the old single "Income" category becomes Business income or Personal income (by the Personal/Business
 * choice, Business if none), and those transactions go back to review. Rules, budgets and your list follow.
 */
export function splitIncome<T extends { budget_transactions: BudgetTxn[]; budget_rules: BudgetRule[]; budget_settings: BudgetSettings }>(d: T): T {
  const to = (sc?: BudgetScope) => INCOME_CATS[sc ?? 'business'];
  const dropIncome = (b?: Record<string, number>) => (b ? Object.fromEntries(Object.entries(b).filter(([k]) => k !== 'Income')) : b);
  return {
    ...d,
    budget_transactions: d.budget_transactions.map((t) => (t.category === 'Income' ? { ...t, category: to(t.scope), scope: t.scope ?? 'business', reviewed: false } : t)),
    budget_rules: d.budget_rules.map((r) => (r.category === 'Income' ? { ...r, category: to(r.scope), scope: r.scope ?? 'business' } : r)),
    budget_settings: {
      ...d.budget_settings,
      categories: (d.budget_settings.categories ?? []).filter((c) => c !== 'Income'),
      ...(d.budget_settings.order ? { order: d.budget_settings.order.filter((c) => c !== 'Income') } : {}),
      budgets: dropIncome(d.budget_settings.budgets) ?? {},
      ...(d.budget_settings.businessBudgets ? { businessBudgets: dropIncome(d.budget_settings.businessBudgets) } : {}),
    },
  };
}
export const BUDGET_CARDS: BudgetCard[] = ['Amex', 'RBC', 'Wealthsimple', 'Other'];

/** Built-in categories plus your own, with the two income categories and "Payment" last. */
export function allCategories(settings: BudgetSettings): string[] {
  if (settings.order?.length) {
    const list = settings.order.filter((c) => c && !NON_SPEND.includes(c));
    return [...list, ...(list.includes('Other') ? [] : ['Other']), ...NON_SPEND];
  }
  const base = BASE_CATEGORIES.filter((c) => !NON_SPEND.includes(c)) as string[];
  const own = (settings.categories ?? []).filter((c) => c && !(BASE_CATEGORIES as readonly string[]).includes(c));
  return [...base, ...own, ...NON_SPEND];
}

/**
 * What money coming into an account is: business or personal income, or null (not income: e.g. transfers, refunds).
 * Unset on an RBC bank account defaults to business income.
 */
export function moneyInOf(a: BudgetAccount): BudgetScope | null {
  // (a rental's income goes to Rental income)
  if (a.moneyIn) return a.moneyIn === 'none' ? null : a.moneyIn;
  return a.kind === 'bank' && a.card === 'RBC' ? 'business' : null;
}

/** Money in on income accounts, still waiting for review and not yet marked: start it as Business/Personal income. */
export function presetIncome(txns: BudgetTxn[], accounts: BudgetAccount[]): BudgetTxn[] {
  const by = new Map(accounts.map((a) => [a.id, a]));
  return txns.map((t) => {
    const a = by.get(t.account);
    const income = a && !t.scope && t.amount < 0 && t.category !== 'Payment' ? moneyInOf(a) : null;
    return income ? { ...t, category: INCOME_CATS[income], scope: income } : t;
  });
}

/** Income for a month (as a positive number), optionally for one scope. */
export function monthIncome(txns: BudgetTxn[], month: string, scope?: BudgetScope): number {
  const sum = txns.filter((t) => isIncomeCat(t.category) && t.date.startsWith(month) && (!scope || t.scope === scope)).reduce((s, t) => s - t.amount, 0);
  return Math.round(sum * 100) / 100;
}

/** The monthly budgets for Personal or Business. */
export const budgetsFor = (settings: BudgetSettings, scope: BudgetScope): Record<string, number> =>
  scope === 'business' ? (settings.businessBudgets ?? {}) : scope === 'personal' ? settings.budgets : (settings.scopeBudgets?.[scope] ?? {});

/** Set one category's monthly budget for a scope. */
export function setBudgetFor(settings: BudgetSettings, scope: BudgetScope, cat: string, v: number): BudgetSettings {
  const next = { ...budgetsFor(settings, scope), [cat]: v };
  if (scope === 'personal') return { ...settings, budgets: next };
  if (scope === 'business') return { ...settings, businessBudgets: next };
  return { ...settings, scopeBudgets: { ...(settings.scopeBudgets ?? {}), [scope]: next } };
}

/** Apply a change to every scope's budget map. */
function mapBudgets(settings: BudgetSettings, fn: (b?: Record<string, number>) => Record<string, number>): Partial<BudgetSettings> {
  const sb = settings.scopeBudgets;
  return {
    budgets: fn(settings.budgets),
    businessBudgets: fn(settings.businessBudgets),
    ...(sb ? { scopeBudgets: Object.fromEntries(Object.entries(sb).map(([k, v]) => [k, fn(v)])) } : {}),
  };
}

/** The scope a rule gives: its own, or the one its income category fixes (e.g. Lourdes income → Lourdes). */
export const ruleScopeOf = (r: BudgetRule): BudgetScope | undefined => r.scope ?? incomeScopeOf(r.category) ?? undefined;

/** One-time: transactions mentioning Lourdes go back to review, unmarked, so they can be put under a rental. */
export function lourdesBack(txns: BudgetTxn[]): BudgetTxn[] {
  return txns.map((t) => {
    if (!/lourdes/i.test(t.merchant)) return t;
    const { scope: _drop, ...rest } = t;
    void _drop;
    return { ...rest, reviewed: false };
  });
}

/** Mark transactions Personal or Business. */
export function setScope(txns: BudgetTxn[], ids: Set<string>, scope: BudgetScope): BudgetTxn[] {
  return txns.map((t) => (ids.has(t.id) ? { ...t, scope } : t));
}

/**
 * Mark transactions Personal or Business, and have matching rules remember it: each rule that matches one of them
 * takes that choice, and other unmarked transactions the same rule matches get it too.
 */
export function setScopeRemember<T extends { budget_transactions: BudgetTxn[]; budget_rules: BudgetRule[] }>(d: T, ids: Set<string>, scope: BudgetScope): T {
  const touched = new Set<string>();
  for (const t of d.budget_transactions) {
    if (!ids.has(t.id)) continue;
    const r = ruleFor(t.merchant, d.budget_rules);
    if (r) touched.add(r.id);
  }
  const rules = d.budget_rules.map((r) => (touched.has(r.id) ? { ...r, scope } : r));
  const txns = d.budget_transactions.map((t) => {
    if (ids.has(t.id)) return { ...t, scope };
    if (!t.scope && touched.size) {
      const r = ruleFor(t.merchant, rules);
      if (r && touched.has(r.id)) return { ...t, scope };
    }
    return t;
  });
  return { ...d, budget_rules: rules, budget_transactions: txns };
}

// ---- category editor ----
// "Other" (the catch-all), the income categories and "Payment" can't be renamed or deleted.
export const FIXED_CATEGORIES = ['Other', 'Business income', 'Personal income', 'Lourdes income', 'Rental income', 'Payment'];
const editable = (settings: BudgetSettings) => allCategories(settings).filter((c) => !NON_SPEND.includes(c));
type BudgetData = { budget_settings: BudgetSettings; budget_transactions: BudgetTxn[]; budget_rules: BudgetRule[] };

export function addCategory<T extends BudgetData>(d: T, name: string): T {
  const c = name.trim().slice(0, 40);
  const list = editable(d.budget_settings);
  if (!c || allCategories(d.budget_settings).some((x) => x.toLowerCase() === c.toLowerCase())) return d;
  const i = list.indexOf('Other');
  const order = i >= 0 ? [...list.slice(0, i), c, ...list.slice(i)] : [...list, c];
  return { ...d, budget_settings: { ...d.budget_settings, order } };
}

/** Rename a category everywhere: its transactions, rules and budget. */
export function renameCategory<T extends BudgetData>(d: T, from: string, to: string): T {
  const c = to.trim().slice(0, 40);
  if (!c || c === from || FIXED_CATEGORIES.includes(from) || allCategories(d.budget_settings).some((x) => x !== from && x.toLowerCase() === c.toLowerCase())) return d;
  const move = (b: Record<string, number> = {}) => {
    const { [from]: amount, ...rest } = b;
    return amount !== undefined ? { ...rest, [c]: amount } : rest;
  };
  return {
    ...d,
    budget_settings: {
      ...d.budget_settings,
      order: editable(d.budget_settings).map((x) => (x === from ? c : x)),
      ...mapBudgets(d.budget_settings, move),
    },
    budget_transactions: d.budget_transactions.map((t) => (t.category === from ? { ...t, category: c } : t)),
    budget_rules: d.budget_rules.map((r) => (r.category === from ? { ...r, category: c } : r)),
  };
}

/** Delete a category: its transactions and rules move to `into` (Other by default) and its budget goes. */
export function deleteCategory<T extends BudgetData>(d: T, cat: string, into = 'Other'): T {
  if (FIXED_CATEGORIES.includes(cat) || cat === into) return d;
  const drop = (b: Record<string, number> = {}) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== cat));
  return {
    ...d,
    budget_settings: {
      ...d.budget_settings,
      order: editable(d.budget_settings).filter((x) => x !== cat),
      ...mapBudgets(d.budget_settings, drop),
    },
    budget_transactions: d.budget_transactions.map((t) => (t.category === cat ? { ...t, category: into } : t)),
    budget_rules: d.budget_rules.map((r) => (r.category === cat ? { ...r, category: into } : r)),
  };
}

/** Move a category up (-1) or down (+1) in the list. */
export function moveCategory<T extends BudgetData>(d: T, cat: string, dir: -1 | 1): T {
  const list = editable(d.budget_settings);
  const i = list.indexOf(cat);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return d;
  const order = [...list];
  [order[i], order[j]] = [order[j], order[i]];
  return { ...d, budget_settings: { ...d.budget_settings, order } };
}
/** Categories that count as spending (income and Payment are left out of totals). */
export const spendCategories = (settings: BudgetSettings) => allCategories(settings).filter((c) => !NON_SPEND.includes(c));

export type RawTxn = { date?: unknown; merchant?: unknown; amount?: unknown; card?: unknown; category?: unknown; pending?: unknown };
export type CleanTxn = Omit<BudgetTxn, 'id' | 'created_at'>;

/** Check and tidy one row from Claude; null if it isn't usable. Card and account come from the account it was uploaded to. */
export function cleanRow(r: RawTxn, account: BudgetAccount, categories: string[]): CleanTxn | null {
  const date = typeof r.date === 'string' ? r.date.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const n = typeof r.amount === 'number' ? r.amount : NaN;
  if (!Number.isFinite(n)) return null;
  const amount = Math.round(n * 100) / 100;
  const merchant = typeof r.merchant === 'string' ? r.merchant.trim().slice(0, 80).trim() : '';
  if (!merchant) return null;
  const card = BUDGET_CARDS.includes(account.card) ? account.card : 'Other';
  const category = categories.includes(r.category as string) ? (r.category as string) : 'Other';
  // Money into an account set as income (e.g. RBC chequing = business income), unless it's a transfer or payment.
  const income = amount < 0 && category !== 'Payment' ? moneyInOf(account) : null;
  if (income) return { date, merchant, amount, card, account: account.id, category: INCOME_CATS[income], pending: r.pending === true, scope: income };
  const sc = incomeScopeOf(category);
  if (sc) return { date, merchant, amount, card, account: account.id, category, pending: r.pending === true, scope: sc };
  return { date, merchant, amount, card, account: account.id, category, pending: r.pending === true, ...(account.scope ? { scope: account.scope } : {}) };
}

/** Merchant name reduced to lowercase letters and digits. */
export const merchantNorm = (m: string) => m.toLowerCase().replace(/[^a-z0-9]/g, '');

/** date | amount to 2 decimals | merchant (letters and digits) | account */
export function txnKey(t: CleanTxn): string {
  return `${t.date}|${t.amount.toFixed(2)}|${merchantNorm(t.merchant)}|${t.account}`;
}

/** A short, stable hash (cyrb53) as hex. */
export function hashId(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** Ids for one image's rows: repeated keys in the same image are numbered 1, 2, 3 so real identical purchases both survive. */
export function idsForImage(rows: CleanTxn[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const k = txnKey(r);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return hashId(`${k}#${n}`);
  });
}

// ---- rules ----

/** The category your rules give this merchant, or null. Longest matching rule wins (most specific). */
export function ruleFor(merchant: string, rules: BudgetRule[]): BudgetRule | null {
  const m = merchantNorm(merchant);
  let best: BudgetRule | null = null;
  for (const r of rules) {
    const k = merchantNorm(r.match);
    if (k && m.includes(k) && (!best || k.length > merchantNorm(best.match).length)) best = r;
  }
  return best;
}
export const ruleCategory = (merchant: string, rules: BudgetRule[]): string | null => ruleFor(merchant, rules)?.category ?? null;

/** A sensible rule text for a merchant: its name without store numbers, locations and card noise. */
export function ruleTextFor(merchant: string): string {
  return (
    merchant
      .replace(/[#*]\s*\d+.*$/, '')
      .replace(/\b\d{3,}\b.*$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim() || merchant.trim()
  );
}

/** Re-classify saved transactions that match a rule (all of them, or only `ids`). */
export function applyRuleToAll(txns: BudgetTxn[], rule: BudgetRule): BudgetTxn[] {
  const k = merchantNorm(rule.match);
  if (!k) return txns;
  return txns.map((t) => (merchantNorm(t.merchant).includes(k) ? { ...t, category: rule.category, ...(ruleScopeOf(rule) ? { scope: ruleScopeOf(rule) } : {}) } : t));
}

// ---- duplicates ----

const dayNum = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, dd) / 86400000);
};
const sameMerchant = (a: string, b: string) => {
  const x = merchantNorm(a);
  const y = merchantNorm(b);
  return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x));
};
/**
 * The same purchase seen pending earlier and posted now (or the other way round): same account, same merchant,
 * posted 0–5 days after the pending date, and an amount within 25% or $5 (restaurant tips, gas pre-authorisations).
 */
function pendingTwin(pending: { date: string; amount: number; merchant: string; account: string }, posted: { date: string; amount: number; merchant: string; account: string }) {
  if (pending.account !== posted.account || Math.sign(pending.amount) !== Math.sign(posted.amount)) return false;
  const gap = dayNum(posted.date) - dayNum(pending.date);
  if (gap < 0 || gap > 5) return false;
  const diff = Math.abs(posted.amount - pending.amount);
  if (diff > Math.max(5, Math.abs(pending.amount) * 0.25)) return false;
  return sameMerchant(pending.merchant, posted.merchant);
}

export type ImageResult = { read: number; added: number; dup: number };

/**
 * Add one image's rows, screening out duplicates:
 * - the same transaction already saved (same id) is skipped and left alone (you may have changed its category);
 * - a posted transaction replaces the pending one it settles, keeping the category you gave it;
 * - a pending transaction that has already posted is skipped.
 * New rows get your rules' category.
 */
export function addImageRows(txns: BudgetTxn[], rows: CleanTxn[], rules: BudgetRule[], nowIso: string): { txns: BudgetTxn[]; result: ImageResult } {
  let list = [...txns];
  const have = new Set(list.map((t) => t.id));
  const ids = idsForImage(rows);
  const result: ImageResult = { read: rows.length, added: 0, dup: 0 };
  const usedTwins = new Set<string>();
  rows.forEach((r, i) => {
    const id = ids[i];
    if (have.has(id)) {
      result.dup++;
      return;
    }
    if (r.pending) {
      const posted = list.find((t) => !t.pending && !usedTwins.has(t.id) && pendingTwin(r, t));
      if (posted) {
        usedTwins.add(posted.id);
        result.dup++;
        return;
      }
    } else {
      const pend = list.find((t) => t.pending && !usedTwins.has(t.id) && pendingTwin(t, r));
      if (pend) {
        // Settled: swap the pending row for the posted one, keeping your category.
        list = list.filter((t) => t.id !== pend.id);
        have.add(id);
        usedTwins.add(id);
        // Still accepted if you'd accepted the pending one and the amount didn't change; otherwise review it again.
        list.push({ ...r, id, category: pend.category, ...(pend.scope ? { scope: pend.scope } : {}), created_at: pend.created_at, reviewed: !!pend.reviewed && pend.amount === r.amount });
        result.dup++;
        return;
      }
    }
    have.add(id);
    const rule = ruleFor(r.merchant, rules);
    list.push({ ...r, id, category: rule?.category ?? r.category, ...(rule && ruleScopeOf(rule) ? { scope: ruleScopeOf(rule) } : {}), created_at: nowIso, reviewed: false });
    result.added++;
  });
  return { txns: list, result };
}

/** Record today's upload for an account (only when at least one valid transaction was read). Several uploads add up. */
export function recordUpload(uploads: Record<string, BudgetUpload>, ymd: string, account: string, files: number, added: number, nowIso: string): Record<string, BudgetUpload> {
  const prev = uploads[ymd];
  const accounts = [...new Set([...(prev?.accounts ?? []), account])];
  return { ...uploads, [ymd]: { ymd, uploaded_at: nowIso, files: (prev?.files ?? 0) + files, added: (prev?.added ?? 0) + added, accounts } };
}

// ---- balance check ----
// The account's balance (as its app shows it) should equal a starting balance plus every saved transaction since.
// A gap means a transaction is missing (or was removed by mistake). Credit cards: purchases raise the balance and
// payments lower it; bank accounts: the other way round.

const round2 = (n: number) => Math.round(n * 100) / 100;
const signOf = (a: BudgetAccount) => (a.kind === 'bank' ? -1 : 1);

function sinceOpening(txns: BudgetTxn[], a: BudgetAccount, opening: { date: string }, posted: boolean): number {
  return txns.filter((t) => t.account === a.id && t.date > opening.date && (!posted || !t.pending)).reduce((s, t) => s + t.amount, 0);
}

export function addDaysIso(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * Compare a balance read from a screenshot. The first time, the starting balance is worked out so that this upload's
 * transactions are all accounted for (it's set to the day before the earliest one); after that, any gap shows.
 * firstDate = the earliest transaction date in this upload.
 */
export function checkBalance(a: BudgetAccount, txns: BudgetTxn[], read: number, firstDate: string | null, nowIso: string): BudgetAccount {
  const sign = signOf(a);
  let opening = a.opening;
  if (!opening) {
    const date = addDaysIso(firstDate ?? nowIso.slice(0, 10), -1);
    opening = { date, balance: round2(read - sign * sinceOpening(txns, a, { date }, false)) };
  }
  const check: BalanceCheck = {
    at: nowIso,
    read: round2(read),
    expected: round2(opening.balance + sign * sinceOpening(txns, a, opening, false)),
    expectedPosted: round2(opening.balance + sign * sinceOpening(txns, a, opening, true)),
  };
  return { ...a, opening, lastCheck: check };
}

/** Recompute the last check against the current transactions (after a remove, a reset or a new starting balance). */
export function recheck(a: BudgetAccount, txns: BudgetTxn[]): BudgetAccount {
  if (!a.lastCheck || !a.opening) return a;
  const sign = signOf(a);
  return {
    ...a,
    lastCheck: {
      ...a.lastCheck,
      expected: round2(a.opening.balance + sign * sinceOpening(txns, a, a.opening, false)),
      expectedPosted: round2(a.opening.balance + sign * sinceOpening(txns, a, a.opening, true)),
    },
  };
}

/** Matches (to the cent), with or without pending transactions, or the gap. */
export function balanceStatus(c: BalanceCheck): { ok: boolean; gap: number; note: string } {
  if (Math.abs(c.read - c.expected) < 0.01) return { ok: true, gap: 0, note: 'Matches' };
  if (Math.abs(c.read - c.expectedPosted) < 0.01) return { ok: true, gap: 0, note: 'Matches (the app’s balance leaves out pending)' };
  return { ok: false, gap: round2(c.read - c.expected), note: '' };
}

/** Start counting again from the balance the app last showed, so it matches now (e.g. after fixing a mistake). */
export function resetOpening(a: BudgetAccount, txns: BudgetTxn[], date: string, balance: number): BudgetAccount {
  return recheck({ ...a, opening: { date, balance: round2(balance) } }, txns);
}

// ---- review ----

/** Transactions still to accept, oldest first (so you work through them in order). */
export function toReview(txns: BudgetTxn[]): BudgetTxn[] {
  // Not accepted yet, or accepted before Personal/Business existed: you choose, so it comes back.
  return txns.filter((t) => !t.reviewed || !t.scope).sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
}

export type ReviewGroup = { key: string; name: string; txns: BudgetTxn[]; total: number; category: string };

/** The part of a merchant name that groups similar ones: store numbers, locations and card noise removed. */
export const groupKey = (merchant: string) => merchantNorm(ruleTextFor(merchant)).slice(0, 24);

/**
 * Review items with similar merchant names grouped together ("TIM HORTONS #1234" and "Tim Hortons 0877"), biggest
 * groups first; one-offs come after, oldest first. category = the most common one in the group.
 */
export function groupReview(txns: BudgetTxn[]): ReviewGroup[] {
  const map = new Map<string, BudgetTxn[]>();
  for (const t of toReview(txns)) {
    const k = groupKey(t.merchant) || t.id;
    map.set(k, [...(map.get(k) ?? []), t]);
  }
  const groups = [...map.entries()].map(([key, list]) => {
    const tally = new Map<string, number>();
    for (const t of list) tally.set(t.category, (tally.get(t.category) ?? 0) + 1);
    const category = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const names = new Map<string, number>();
    for (const t of list) {
      const n = ruleTextFor(t.merchant);
      names.set(n, (names.get(n) ?? 0) + 1);
    }
    const name = [...names.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return { key, name, txns: list, total: Math.round(list.reduce((s, t) => s + t.amount, 0) * 100) / 100, category };
  });
  return groups.sort((a, b) => b.txns.length - a.txns.length || a.txns[0].date.localeCompare(b.txns[0].date));
}

/** Accept transactions (only ones marked Personal or Business). */
export function acceptTxns(txns: BudgetTxn[], ids: Set<string>): BudgetTxn[] {
  return txns.map((t) => (ids.has(t.id) && t.scope ? { ...t, reviewed: true } : t));
}

// ---- month check ----
// Does an account's month look fully uploaded? Judged from the dates of its transactions: nothing near the start of
// the month, nothing near the end (or near today for the current month), or a long stretch with none in between
// usually means a screenshot was skipped. Quiet accounts (few transactions) get more slack.

export type MonthCheck = { ok: boolean; count: number; first?: string; last?: string; issues: string[] };

const shortDate = (ymd: string) => {
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [, m, d] = ymd.split('-').map(Number);
  return `${names[m - 1]} ${d}`;
};

export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** todayYmd: Toronto date. Future months come back ok with no transactions. */
export function monthCheck(txns: BudgetTxn[], accountId: string, month: string, todayYmd: string): MonthCheck {
  const start = `${month}-01`;
  if (start > todayYmd) return { ok: true, count: 0, issues: [] };
  const end = monthEnd(month) < todayYmd ? monthEnd(month) : todayYmd;
  const dates = [...new Set(txns.filter((t) => t.account === accountId && t.date.startsWith(month)).map((t) => t.date))].sort();
  const count = txns.filter((t) => t.account === accountId && t.date.startsWith(month)).length;
  if (!dates.length) return { ok: false, count: 0, issues: [`No transactions for ${shortDate(start)}–${shortDate(end)} yet.`] };
  const slack = count >= 15 ? 5 : count >= 6 ? 8 : 12; // days without a transaction before it looks like a gap
  const issues: string[] = [];
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (dayNum(first) - dayNum(start) > slack) issues.push(`Nothing before ${shortDate(first)}: the start of the month may be missing.`);
  for (let i = 1; i < dates.length; i++) {
    if (dayNum(dates[i]) - dayNum(dates[i - 1]) - 1 > slack) issues.push(`Nothing between ${shortDate(dates[i - 1])} and ${shortDate(dates[i])}: a screenshot may be missing.`);
  }
  if (dayNum(end) - dayNum(last) > slack) issues.push(`Nothing after ${shortDate(last)}: ${end === todayYmd ? 'the latest transactions' : 'the end of the month'} may be missing.`);
  return { ok: !issues.length, count, first, last, issues };
}

// ---- month views ----

/** The month's transactions (optionally one account's), newest first. month = "YYYY-MM". */
export function monthTxns(txns: BudgetTxn[], month: string, account?: string, scope?: BudgetScope): BudgetTxn[] {
  return txns
    .filter((t) => t.date.startsWith(month) && (!account || t.account === account) && (!scope || t.scope === scope))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
}

/** Spending per category for a month (refunds in a category reduce it; payments are left out). */
export function monthSpend(txns: BudgetTxn[], month: string, account?: string, scope?: BudgetScope): { byCat: Record<string, number>; total: number } {
  const byCat: Record<string, number> = {};
  let total = 0;
  for (const t of txns) {
    if (!t.date.startsWith(month) || NON_SPEND.includes(t.category) || (account && t.account !== account) || (scope && t.scope !== scope)) continue;
    byCat[t.category] = (byCat[t.category] ?? 0) + t.amount;
    total += t.amount;
  }
  return { byCat, total: Math.round(total * 100) / 100 };
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export function fmtMoney(n: number): string {
  const v = Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${n < 0 ? '−' : ''}$${v}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${names[m - 1]} ${y}`;
}
