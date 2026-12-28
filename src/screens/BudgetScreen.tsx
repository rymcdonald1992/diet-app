import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { AccountForm, CategoryPicker, ScopeChips } from '../components/BudgetBits';
import { BudgetUpload } from '../components/BudgetUpload';
import { BudgetCategories } from '../components/BudgetCategories';
import { Bar, Button, C, Card, H, Row, s, Sub, Segmented } from '../components/ui';
import {
  acceptTxns,
  applyRuleToAll,
  balanceStatus,
  fmtMoney,
  monthCheck,
  toReview,
  recheck,
  resetOpening,
  merchantNorm,
  monthLabel,
  monthSpend,
  monthTxns,
  ruleTextFor,
  shiftMonth,
  spendCategories,
  groupReview,
  ReviewGroup,
  monthIncome,
  moneyInOf,
  budgetsFor,
  budgetsKey,
  SCOPE_LABEL,
  setScopeRemember,
  withCategory,
  allCategories,
  incomeScopeOf,
} from '../budget';
import { budgetLockFor, torontoNow } from '../budgetLock';
import { prettyDate, uid } from '../calc';
import { useStore } from '../store';
import { canUndo, trackBudget, undoBudget } from '../budgetHistory';
import { AppData, BudgetAccount, BudgetRule, BudgetTxn, BudgetScope } from '../types';

type Section = 'overview' | 'categories';

const AMBER = '#F59E0B';
const barColor = (spent: number, budget: number) => (budget > 0 && spent > budget ? C.danger : budget > 0 && spent >= 0.85 * budget ? AMBER : C.primary);

/** Add (or replace) a rule and re-classify saved transactions that match it. */
function withRule(d: AppData, match: string, category: string, scope?: BudgetScope): AppData {
  const rule: BudgetRule = { id: uid(), match: match.trim(), category, ...(scope ? { scope } : {}) };
  const k = merchantNorm(rule.match);
  return {
    ...d,
    budget_rules: [...d.budget_rules.filter((r) => merchantNorm(r.match) !== k), rule],
    budget_transactions: applyRuleToAll(d.budget_transactions, rule),
  };
}

export function BudgetScreen() {
  const { data } = useStore();
  trackBudget(data); // for Undo
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const now = torontoNow();
  const [month, setMonth] = useState(now.ymd.slice(0, 7));
  const [openId, setOpenId] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('overview');
  const [scope, setScopeView] = useState<BudgetScope>('personal');
  const account = data.budget_accounts.find((a) => a.id === openId);
  if (account) return <AccountScreen account={account} month={month} setMonth={setMonth} onBack={() => setOpenId(null)} />;
  const header = <BudgetHeader section={section} setSection={setSection} />;
  if (section === 'categories')
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        {header}
        <BudgetCategories />
      </ScrollView>
    );
  return <Overview month={month} setMonth={setMonth} onOpen={setOpenId} header={header} scope={scope} setScope={setScopeView} />;
}

function BudgetHeader({ section, setSection }: { section: Section; setSection: (s: Section) => void }) {
  return (
    <>
      <Row style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <Text style={{ fontSize: 28, fontWeight: '800', color: C.text }}>Budget</Text>
        <Row style={{ gap: 8 }}>
          <UndoButton />
          <StatusPill />
        </Row>
      </Row>
      <View style={{ marginBottom: 12 }}>
        <Segmented
          options={[
            { value: 'overview' as const, label: 'Overview' },
            { value: 'categories' as const, label: 'Categories' },
          ]}
          value={section}
          onChange={setSection}
        />
      </View>
    </>
  );
}

/** Takes back the last change on the Budget tab (e.g. an accidental Accept). */
function UndoButton() {
  const { update } = useStore();
  if (!canUndo()) return null;
  return (
    <Pressable onPress={() => undoBudget(update)} hitSlop={8} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: C.card }}>
      <Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>↶ Undo</Text>
    </Pressable>
  );
}

function StatusPill() {
  const { data } = useStore();
  const lock = budgetLockFor(data.budget_uploads, data.budget_accounts, torontoNow());
  const pill = lock.status === 'uploaded' ? { bg: C.primarySoft, fg: C.primary } : lock.status === 'due' ? { bg: '#FEF3C7', fg: '#B45309' } : { bg: C.dangerSoft, fg: C.danger };
  return (
    <View
      style={{
        backgroundColor: pill.bg,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 5,
      }}
    >
      <Text style={{ color: pill.fg, fontWeight: '700', fontSize: 13 }}>{lock.pill}</Text>
    </View>
  );
}

function MonthSwitcher({ month, setMonth }: { month: string; setMonth: (f: (m: string) => string) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginBottom: 10 }}>
      <Pressable onPress={() => setMonth((m) => shiftMonth(m, -1))} hitSlop={10}>
        <Text style={{ fontSize: 24, color: C.primary, paddingHorizontal: 8 }}>‹</Text>
      </Pressable>
      <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{monthLabel(month)}</Text>
      <Pressable onPress={() => setMonth((m) => shiftMonth(m, 1))} hitSlop={10}>
        <Text style={{ fontSize: 24, color: C.primary, paddingHorizontal: 8 }}>›</Text>
      </Pressable>
    </Row>
  );
}

type MonthProps = {
  month: string;
  setMonth: (f: (m: string) => string) => void;
};

function Overview({ month, setMonth, onOpen, header, scope, setScope }: MonthProps & { onOpen: (id: string) => void; header: React.ReactNode; scope: BudgetScope; setScope: (s: BudgetScope) => void }) {
  const { data } = useStore();
  const [adding, setAdding] = useState(false);
  const { byCat, total } = monthSpend(data.budget_transactions, month, undefined, scope);
  const budgets = budgetsFor(data.budget_settings, scope);
  const income = monthIncome(data.budget_transactions, month, scope);
  const cats = spendCategories(data.budget_settings);
  const totalBudget = cats.reduce((a, c) => a + (budgets[c] ?? 0), 0);
  const left = totalBudget - total;
  const txns = monthTxns(data.budget_transactions, month, undefined, scope);
  const uploadedToday = data.budget_uploads[torontoNow().ymd]?.accounts ?? [];
  const names = Object.fromEntries(data.budget_accounts.map((a) => [a.id, a.name]));
  const review = toReview(data.budget_transactions);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      {header}

      <Card>
        <H>🏦 Accounts</H>
        <Sub style={{ marginBottom: 6 }}>Tap an account to upload its screenshots and see its transactions. Every account needs an upload by 6:30 pm each day.</Sub>
        {data.budget_accounts.map((a) => {
          const spent = monthSpend(data.budget_transactions, month, a.id).total;
          return (
            <Pressable
              key={a.id}
              onPress={() => onOpen(a.id)}
              style={{
                paddingVertical: 10,
                borderTopWidth: 1,
                borderTopColor: C.line,
              }}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: '600', color: C.text }}>{a.name}</Text>
                  <Sub>
                    {a.card} · {uploadedToday.includes(a.id) ? '✅ uploaded today' : 'not uploaded today'}
                    {a.lastCheck ? (balanceStatus(a.lastCheck).ok ? ' · balance ✅' : ` · ⚠️ ${fmtMoney(Math.abs(balanceStatus(a.lastCheck).gap))} off`) : ''}
                  </Sub>
                </View>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>{fmtMoney(spent)} ›</Text>
              </Row>
            </Pressable>
          );
        })}
        {adding || !data.budget_accounts.length ? (
          <View
            style={{
              borderTopWidth: data.budget_accounts.length ? 1 : 0,
              borderTopColor: C.line,
              paddingTop: 10,
            }}
          >
            <AccountForm onDone={() => setAdding(false)} />
          </View>
        ) : (
          <Button small kind="ghost" title="+ Add account" onPress={() => setAdding(true)} style={{ marginTop: 8 }} />
        )}
      </Card>

      {review.length ? (
        <>
          <ReviewCard txns={review} names={names} />
          <RulesCard />
        </>
      ) : (
        <>
          <View style={{ marginBottom: 12 }}>
            <Segmented
              options={[
                { value: 'personal' as const, label: '🏠 Personal' },
                { value: 'business' as const, label: '💼 Business' },
              ]}
              value={scope}
              onChange={setScope}
            />
          </View>
          <Card>
            <MonthSwitcher month={month} setMonth={setMonth} />
            <Text style={{ fontSize: 32, fontWeight: '800', color: C.text }}>{fmtMoney(total)}</Text>
            <Sub>{SCOPE_LABEL[scope].toLowerCase()} spending this month, all accounts</Sub>
            {income > 0 ? (
              <Text style={{ marginTop: 6, fontSize: 15, fontWeight: '700', color: C.primary }}>
                💵 {fmtMoney(income)} {SCOPE_LABEL[scope].toLowerCase()} income{income - total >= 0 ? ` · ${fmtMoney(income - total)} more in than out` : ` · ${fmtMoney(total - income)} more out than in`}
              </Text>
            ) : null}
            {totalBudget > 0 ? (
              <>
                <View style={{ marginTop: 10 }}>
                  <Bar value={Math.max(0, total)} max={totalBudget} color={barColor(total, totalBudget)} />
                </View>
                <Text
                  style={{
                    marginTop: 6,
                    fontSize: 15,
                    fontWeight: '700',
                    color: left >= 0 ? C.primary : C.danger,
                  }}
                >
                  {left >= 0 ? `${fmtMoney(left)} left` : `${fmtMoney(-left)} over`} of {fmtMoney(totalBudget)}
                </Text>
              </>
            ) : (
              <Sub style={{ marginTop: 6 }}>Set a monthly budget for each category below to see what’s left.</Sub>
            )}
          </Card>

          <MonthCheckCard month={month} />

          <Card>
            <H>{SCOPE_LABEL[scope]} categories</H>
            <Sub style={{ marginBottom: 6 }}>Monthly {SCOPE_LABEL[scope].toLowerCase()} budget per category. Payments to your cards aren’t counted as spending.</Sub>
            {cats
              .filter((c) => (budgets[c] ?? 0) > 0 || txns.some((t) => t.category === c))
              .map((c) => (
                <CategoryRow key={`${scope}:${c}:${budgets[c] ?? 0}`} cat={c} spent={byCat[c] ?? 0} budget={budgets[c] ?? 0} scope={scope} />
              ))}
            {cats.some((c) => !((budgets[c] ?? 0) > 0 || txns.some((t) => t.category === c))) ? (
              <Sub style={{ marginTop: 6 }}>Categories with no spending this month and no budget are hidden. Set a budget for any of them in Categories.</Sub>
            ) : null}
          </Card>

          <RulesCard />

          <Card>
            <H>{SCOPE_LABEL[scope]} transactions by category</H>
            {txns.length ? (
              <>
                <Sub style={{ marginBottom: 4 }}>Tap a category to see its transactions.</Sub>
                {allCategories(data.budget_settings)
                  .filter((c) => txns.some((t) => t.category === c))
                  .concat([...new Set(txns.map((t) => t.category))].filter((c) => !allCategories(data.budget_settings).includes(c)))
                  .map((c) => (
                    <CategoryGroup key={c} cat={c} txns={txns.filter((t) => t.category === c)} names={names} budget={budgets[c] ?? 0} />
                  ))}
              </>
            ) : (
              <Sub>No transactions for {monthLabel(month)} yet.</Sub>
            )}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

function AccountScreen({ account, month, setMonth, onBack }: MonthProps & { account: BudgetAccount; onBack: () => void }) {
  const { data, update } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState(account.name);
  const txns = monthTxns(data.budget_transactions, month, account.id);
  const { total } = monthSpend(data.budget_transactions, month, account.id);
  const uploaded = (data.budget_uploads[torontoNow().ymd]?.accounts ?? []).includes(account.id);
  const rename = () =>
    name.trim() &&
    name.trim() !== account.name &&
    update((d) => ({
      ...d,
      budget_accounts: d.budget_accounts.map((a) => (a.id === account.id ? { ...a, name: name.trim() } : a)),
    }));
  const remove = () => {
    onBack();
    update((d) => ({
      ...d,
      budget_accounts: d.budget_accounts.filter((a) => a.id !== account.id),
      budget_transactions: d.budget_transactions.filter((t) => t.account !== account.id),
    }));
  };
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <Pressable onPress={onBack} hitSlop={10}>
          <Text style={{ fontSize: 16, color: C.primary, fontWeight: '600' }}>‹ Budget</Text>
        </Pressable>
        <Row style={{ gap: 8 }}>
          <UndoButton />
          <StatusPill />
        </Row>
      </Row>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.text }}>{account.name}</Text>
      <Sub style={{ marginBottom: 12 }}>
        {account.card} · {uploaded ? '✅ uploaded today' : 'not uploaded today'}
      </Sub>

      <Card>
        <H>📸 Upload</H>
        <Sub style={{ marginBottom: 10 }}>
          Screenshot this account’s transaction list (several screenshots is fine). Transactions already recorded are skipped, and a pending charge that has since posted is
          replaced, not doubled.
        </Sub>
        <BudgetUpload account={account} />
      </Card>

      <BalanceCard account={account} />

      <Card>
        <MonthSwitcher month={month} setMonth={setMonth} />
        <Text style={{ fontSize: 28, fontWeight: '800', color: C.text }}>{fmtMoney(total)}</Text>
        <Sub style={{ marginBottom: 6 }}>spent this month on {account.name}</Sub>
        <MonthCheckLine accountId={account.id} month={month} />
        {txns.length ? txns.map((t) => <TxnRow key={t.id} t={t} />) : <Sub>No transactions for {monthLabel(month)} yet.</Sub>}
      </Card>

      <Card>
        <H>Account</H>
        <Row style={{ gap: 8, marginTop: 4 }}>
          <View style={[s.inputWrap, { flex: 1 }]}>
            <TextInput value={name} onChangeText={setName} onEndEditing={rename} onSubmitEditing={rename} style={s.input} returnKeyType="done" />
          </View>
        </Row>
        {account.kind === 'bank' ? (
          <>
            <Sub style={{ marginTop: 10, marginBottom: 6 }}>Money coming in (deposits, e-transfers) starts as:</Sub>
            <Segmented
              options={[
                { value: 'business' as const, label: 'Business income' },
                { value: 'personal' as const, label: 'Personal income' },
                { value: 'none' as const, label: 'Not income' },
              ]}
              value={moneyInOf(account) ?? 'none'}
              onChange={(v) => update((d) => ({ ...d, budget_accounts: d.budget_accounts.map((a) => (a.id === account.id ? { ...a, moneyIn: v } : a)) }))}
            />
            <Sub style={{ marginTop: 4 }}>You still review and accept each one.</Sub>
          </>
        ) : null}
        <Sub style={{ marginTop: 10, marginBottom: 6 }}>Spending from this account starts as:</Sub>
        <Segmented
          options={[
            { value: 'ask' as const, label: 'Ask each time' },
            { value: 'personal' as const, label: 'Personal' },
            { value: 'business' as const, label: 'Business' },
          ]}
          value={account.scope ?? 'ask'}
          onChange={(v) =>
            update((d) => ({
              ...d,
              budget_accounts: d.budget_accounts.map((a) => {
                if (a.id !== account.id) return a;
                const { scope: _old, ...rest } = a;
                void _old;
                return v === 'ask' ? rest : { ...rest, scope: v };
              }),
            }))
          }
        />
        <Button
          small
          kind="ghost"
          title={confirm ? 'Tap again to remove it and its transactions' : 'Remove account'}
          onPress={() => (confirm ? remove() : setConfirm(true))}
          style={{
            marginTop: 10,
            ...(confirm ? { backgroundColor: C.dangerSoft } : {}),
          }}
        />
      </Card>
    </ScrollView>
  );
}

/** What the account's app says vs what the saved transactions add up to, so a missing one shows. */
function BalanceCard({ account }: { account: BudgetAccount }) {
  const { update } = useStore();
  const [editing, setEditing] = useState(false);
  const [bal, setBal] = useState('');
  const [date, setDate] = useState('');
  const c = account.lastCheck;
  const st = c ? balanceStatus(c) : null;
  const saveOpening = () => {
    const v = parseFloat(bal.replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(v) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    update((d) => ({
      ...d,
      budget_accounts: d.budget_accounts.map((a) => (a.id === account.id ? resetOpening(a, d.budget_transactions, date, v) : a)),
    }));
    setEditing(false);
  };
  const matchNow = () =>
    c &&
    Alert.alert(
      'Start counting from here?',
      `This sets the starting balance so My Diet agrees with the app’s ${fmtMoney(c.read)} now. Only do this once you’ve checked nothing is missing.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Match it',
          onPress: () =>
            update((d) => ({
              ...d,
              budget_accounts: d.budget_accounts.map((a) => {
                if (a.id !== account.id || !a.opening || !a.lastCheck) return a;
                const diff = a.lastCheck.read - a.lastCheck.expected;
                return resetOpening(a, d.budget_transactions, a.opening.date, a.opening.balance + diff);
              }),
            })),
        },
      ],
    );
  return (
    <Card>
      <H>🧮 Balance check</H>
      {c && st ? (
        <>
          <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <Sub>App’s balance</Sub>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>{fmtMoney(c.read)}</Text>
          </Row>
          <Row style={{ justifyContent: 'space-between', marginTop: 2 }}>
            <Sub>Saved transactions add up to</Sub>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>{fmtMoney(c.expected)}</Text>
          </Row>
          <View
            style={{
              marginTop: 8,
              backgroundColor: st.ok ? C.primarySoft : C.dangerSoft,
              borderRadius: 10,
              padding: 10,
            }}
          >
            <Text
              style={{
                fontSize: 15,
                fontWeight: '700',
                color: st.ok ? C.primary : C.danger,
              }}
            >
              {st.ok
                ? `✅ ${st.note}: nothing missing`
                : `⚠️ ${fmtMoney(Math.abs(st.gap))} ${st.gap > 0 ? 'higher in the app' : 'lower in the app'}: a transaction may be missing or was removed`}
            </Text>
            {!st.ok ? (
              <Sub style={{ marginTop: 4 }}>
                Upload a screenshot going further back, or check for a transaction you removed. If it’s a timing difference (like interest posted today), tap “Match it”.
              </Sub>
            ) : null}
          </View>
          <Sub style={{ marginTop: 6 }}>
            Checked {prettyDate(c.at.slice(0, 10))}. Counting from {fmtMoney(account.opening?.balance ?? 0)} at the end of{' '}
            {account.opening ? prettyDate(account.opening.date) : '—'}.
          </Sub>
        </>
      ) : (
        <Sub>Include the balance at the top of the screenshot when you upload, and My Diet will check it against the transactions it has saved.</Sub>
      )}
      <Row style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        {c && st && !st.ok ? <Button small kind="ghost" title="Match it" onPress={matchNow} /> : null}
        <Button small kind="ghost" title={editing ? 'Cancel' : 'Set starting balance'} onPress={() => setEditing((e) => !e)} />
      </Row>
      {editing && (
        <View style={{ marginTop: 8 }}>
          <Sub style={{ marginBottom: 6 }}>The balance at the end of a day (e.g. from a statement). Every saved transaction after that day is added to it.</Sub>
          <Row style={{ gap: 8 }}>
            <View style={[s.inputWrap, { flex: 1 }]}>
              <Text style={s.suffix}>$</Text>
              <TextInput value={bal} onChangeText={setBal} placeholder="Balance" placeholderTextColor={C.sub} keyboardType="numbers-and-punctuation" style={s.input} />
            </View>
            <View style={[s.inputWrap, { flex: 1 }]}>
              <TextInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor={C.sub} keyboardType="numbers-and-punctuation" style={s.input} />
            </View>
          </Row>
          <Button small title="Save" onPress={saveOpening} style={{ marginTop: 8 }} />
        </View>
      )}
    </Card>
  );
}

/** New transactions to check and accept. Your budget results show once this is clear. */
function ReviewCard({ txns, names }: { txns: BudgetTxn[]; names: Record<string, string> }) {
  const { update } = useStore();
  const [confirmAll, setConfirmAll] = useState(false);
  useEffect(() => {
    if (!confirmAll) return;
    const timer = setTimeout(() => setConfirmAll(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmAll]);
  const groups = groupReview(txns);
  const shown = groups.slice(0, 40);
  const shownCount = shown.reduce((n, g) => n + g.txns.length, 0);
  const ready = txns.filter((t) => t.scope);
  const acceptAll = () => {
    const ids = new Set(ready.map((t) => t.id));
    update((d) => ({
      ...d,
      budget_transactions: acceptTxns(d.budget_transactions, ids),
    }));
    setConfirmAll(false);
  };
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H>📥 To review ({txns.length})</H>
      </Row>
      <Sub style={{ marginBottom: 6 }}>
        Mark each one Personal or Business, check its category, and tap Accept. Similar merchants are grouped so you can set the category and accept them together. Once this list is clear, your budget results
        for the month show.
      </Sub>
      {shown.map((g) =>
        g.txns.length > 1 ? <GroupRow key={g.key} g={g} names={names} /> : <TxnRow key={g.txns[0].id} t={g.txns[0]} accountName={names[g.txns[0].account]} review />,
      )}
      {txns.length > shownCount ? <Sub style={{ marginTop: 6 }}>+ {txns.length - shownCount} more after these.</Sub> : null}
      <Button
        small
        kind="ghost"
        title={
          !ready.length
            ? 'Mark Personal or Business to accept'
            : confirmAll
              ? `Tap again to accept ${ready.length} as they are`
              : `Accept all ${ready.length} marked Personal/Business${ready.length < txns.length ? ` (${txns.length - ready.length} still to mark)` : ''}`
        }
        disabled={!ready.length}
        onPress={() => (confirmAll ? acceptAll() : setConfirmAll(true))}
        style={{ marginTop: 10 }}
      />
    </Card>
  );
}

/** Similar transactions together: one category for all of them, and accept them in one tap. */
function GroupRow({ g, names }: { g: ReviewGroup; names: Record<string, string> }) {
  const { update } = useStore();
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const ids = new Set(g.txns.map((t) => t.id));
  const mixed = g.txns.some((t) => t.category !== g.category);
  const groupScope = g.txns.every((t) => t.scope && t.scope === g.txns[0].scope) ? g.txns[0].scope : undefined;
  const scopeMixed = !groupScope && g.txns.some((t) => t.scope);
  const ready = g.txns.every((t) => t.scope);
  const setCat = (c: string) => {
    setPicking(false);
    update((d) => ({ ...d, budget_transactions: d.budget_transactions.map((x) => (ids.has(x.id) ? withCategory(x, c) : x)) }));
    Alert.alert('Make it a rule?', `Always put merchants containing “${g.name}” in ${c}? This also updates ones already saved.`, [
      { text: 'Just these', style: 'cancel' },
      { text: 'Always', onPress: () => update((d) => withRule(d, g.name, c, groupScope)) },
    ]);
  };
  const dates = g.txns.map((t) => t.date).sort();
  return (
    <View style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: '#FAFAFB' }}>
      <Row style={{ justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: C.text }} numberOfLines={1}>
          {g.name} <Text style={{ color: C.sub, fontWeight: '600' }}>×{g.txns.length}</Text>
        </Text>
        <Text style={{ fontSize: 15, fontWeight: '700', color: g.total < 0 ? C.primary : C.text }}>{fmtMoney(g.total)}</Text>
      </Row>
      <Sub style={{ marginTop: 2 }}>
        {prettyDate(dates[0])}
        {dates.length > 1 && dates[dates.length - 1] !== dates[0] ? ` to ${prettyDate(dates[dates.length - 1])}` : ''}
        {mixed ? ' · mixed categories' : ''}
      </Sub>
      <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
        <Pressable onPress={() => setPicking(true)} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
          <Text style={{ fontSize: 13, color: C.text }}>
            {mixed ? 'Set all…' : g.category} ▾
          </Text>
        </Pressable>
        <ScopeChips value={groupScope} mixed={scopeMixed} onChange={(sc) => update((d) => setScopeRemember(d, ids, sc))} />
      </Row>
      <Row style={{ justifyContent: 'flex-end', marginTop: 6 }}>
        <Row style={{ gap: 8 }}>
          <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8} style={{ paddingHorizontal: 8, paddingVertical: 5 }}>
            <Text style={{ fontSize: 13, color: C.primary, fontWeight: '600' }}>{open ? 'Hide ▴' : 'Show ▾'}</Text>
          </Pressable>
          <Pressable
            disabled={!ready}
            onPress={() => update((d) => ({ ...d, budget_transactions: acceptTxns(d.budget_transactions, ids) }))}
            hitSlop={8}
            style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, backgroundColor: ready ? C.primary : C.line }}
          >
            <Text style={{ fontSize: 13, color: ready ? '#fff' : C.sub, fontWeight: '700' }}>{ready ? `✓ Accept all ${g.txns.length}` : 'Pick Personal/Business'}</Text>
          </Pressable>
        </Row>
      </Row>
      {open ? (
        <View style={{ marginTop: 6, paddingLeft: 10 }}>
          {g.txns.map((t) => (
            <TxnRow key={t.id} t={t} accountName={names[t.account]} review />
          ))}
        </View>
      ) : null}
      <CategoryPicker visible={picking} title={`${g.name} (${g.txns.length})`} current={mixed ? undefined : g.category} onPick={setCat} onClose={() => setPicking(false)} />
    </View>
  );
}

/** Each account's month: does it look fully uploaded, judging from the transaction dates? */
function MonthCheckCard({ month }: { month: string }) {
  const { data } = useStore();
  if (!data.budget_accounts.length) return null;
  return (
    <Card>
      <H>📆 Month check</H>
      <Sub style={{ marginBottom: 4 }}>Looks for stretches with no transactions, which usually means a screenshot was missed.</Sub>
      {data.budget_accounts.map((a) => (
        <View
          key={a.id}
          style={{
            paddingVertical: 8,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>{a.name}</Text>
          <MonthCheckLine accountId={a.id} month={month} />
        </View>
      ))}
    </Card>
  );
}

function MonthCheckLine({ accountId, month }: { accountId: string; month: string }) {
  const { data } = useStore();
  const c = monthCheck(data.budget_transactions, accountId, month, torontoNow().ymd);
  if (c.ok && !c.count) return null;
  return c.ok ? (
    <Text style={{ fontSize: 13, color: C.primary, fontWeight: '600' }}>
      ✅ Looks complete: {c.count} transactions, {prettyDate(c.first!)} to {prettyDate(c.last!)}
    </Text>
  ) : (
    <View>
      {c.issues.map((i) => (
        <Text key={i} style={{ fontSize: 13, color: C.danger, fontWeight: '600' }}>
          ⚠️ {i}
        </Text>
      ))}
    </View>
  );
}

/** One category's transactions for the month, collapsed to a total until tapped. */
function CategoryGroup({ cat, txns, names, budget }: { cat: string; txns: BudgetTxn[]; names: Record<string, string>; budget: number }) {
  const [open, setOpen] = useState(false);
  const income = !!incomeScopeOf(cat);
  const total = Math.round(txns.reduce((s, t) => s + t.amount, 0) * 100) / 100;
  const shown = income ? -total : total;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.line }}>
      <Pressable onPress={() => setOpen((o) => !o)} style={{ paddingVertical: 11 }}>
        <Row style={{ justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: C.text }}>
            {open ? '▾' : '▸'} {cat} <Text style={{ color: C.sub, fontWeight: '500' }}>· {txns.length}</Text>
          </Text>
          <Text style={{ fontSize: 15, fontWeight: '700', color: income ? C.primary : budget > 0 && total > budget ? C.danger : C.text }}>
            {fmtMoney(shown)}
            {budget > 0 && !income && cat !== 'Payment' ? <Text style={{ color: C.sub, fontWeight: '500', fontSize: 13 }}> / {fmtMoney(budget)}</Text> : null}
          </Text>
        </Row>
      </Pressable>
      {open ? (
        <View style={{ paddingLeft: 10, paddingBottom: 6 }}>
          {txns.map((t) => (
            <TxnRow key={t.id} t={t} accountName={names[t.account]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function CategoryRow({ cat, spent, budget, scope }: { cat: string; spent: number; budget: number; scope: BudgetScope }) {
  const { update } = useStore();
  const [text, setText] = useState(budget ? String(budget) : '');
  const save = () => {
    const v = Math.max(0, Math.round((parseFloat(text.replace(/[^0-9.]/g, '')) || 0) * 100) / 100);
    update((d) => ({
      ...d,
      budget_settings: {
        ...d.budget_settings,
        [budgetsKey(scope)]: { ...budgetsFor(d.budget_settings, scope), [cat]: v },
      },
    }));
  };
  return (
    <View style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line }}>
      <Row style={{ justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>{cat}</Text>
          <Text
            style={{
              fontSize: 13,
              color: budget > 0 && spent > budget ? C.danger : C.sub,
            }}
          >
            {fmtMoney(spent)}
            {budget > 0 ? ` of ${fmtMoney(budget)}` : ''}
          </Text>
        </View>
        <View style={[s.inputWrap, { width: 110 }]}>
          <Text style={s.suffix}>$</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            onEndEditing={save}
            onSubmitEditing={save}
            keyboardType="decimal-pad"
            returnKeyType="done"
            placeholder="Budget"
            placeholderTextColor={C.sub}
            style={s.input}
          />
        </View>
      </Row>
      {budget > 0 ? (
        <View style={{ marginTop: 6 }}>
          <Bar value={Math.max(0, spent)} max={budget} color={barColor(spent, budget)} />
        </View>
      ) : null}
    </View>
  );
}

function RulesCard() {
  const { data, update } = useStore();
  const [match, setMatch] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [ruleScope, setRuleScope] = useState<BudgetScope | undefined>(undefined);
  const add = () => {
    if (!match.trim() || !cat) return;
    update((d) => withRule(d, match, cat, ruleScope));
    setMatch('');
    setCat(null);
    setRuleScope(undefined);
  };
  return (
    <Card>
      <H>🏷️ Rules</H>
      <Sub style={{ marginBottom: 6 }}>
        Any transaction whose merchant contains the text gets that category, for new uploads and the ones already saved. Tip: change a transaction’s category and tap “Always” to
        make a rule.
      </Sub>
      {data.budget_rules.map((r) => (
        <Row
          key={r.id}
          style={{
            justifyContent: 'space-between',
            paddingVertical: 8,
            borderTopWidth: 1,
            borderTopColor: C.line,
          }}
        >
          <Text style={{ flex: 1, fontSize: 15, color: C.text }}>
            “{r.match}” → <Text style={{ fontWeight: '700' }}>{r.category}</Text>
            {r.scope ? <Text style={{ color: C.sub }}> · {SCOPE_LABEL[r.scope]}</Text> : null}
          </Text>
          <Pressable
            onPress={() =>
              update((d) => ({
                ...d,
                budget_rules: d.budget_rules.filter((x) => x.id !== r.id),
              }))
            }
            hitSlop={10}
          >
            <Text style={{ color: C.danger, fontSize: 16, paddingHorizontal: 6 }}>✕</Text>
          </Pressable>
        </Row>
      ))}
      <Row style={{ gap: 8, marginTop: 8 }}>
        <View style={[s.inputWrap, { flex: 1 }]}>
          <TextInput value={match} onChangeText={setMatch} placeholder="Merchant contains…" placeholderTextColor={C.sub} style={s.input} />
        </View>
        <Pressable
          onPress={() => setPicking(true)}
          style={{
            borderWidth: 1,
            borderColor: C.line,
            borderRadius: 8,
            paddingHorizontal: 10,
            paddingVertical: 9,
          }}
        >
          <Text style={{ fontSize: 14, color: cat ? C.text : C.sub }}>{cat ?? 'Category'} ▾</Text>
        </Pressable>
      </Row>
      <Row style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
        <ScopeChips value={ruleScope} mixed={!ruleScope} onChange={(sc) => setRuleScope((cur) => (cur === sc ? undefined : sc))} />
        <Sub style={{ flex: 1 }}>{ruleScope ? `Also marks them ${SCOPE_LABEL[ruleScope]}` : 'Optional: also mark Personal/Business'}</Sub>
      </Row>
      <Button small title="+ Add rule" onPress={add} disabled={!match.trim() || !cat} style={{ marginTop: 8 }} />
      <CategoryPicker
        visible={picking}
        title="Category for this rule"
        current={cat ?? undefined}
        onClose={() => setPicking(false)}
        onPick={(c) => {
          setCat(c);
          setPicking(false);
        }}
      />
    </Card>
  );
}

function TxnRow({ t, accountName, review }: { t: BudgetTxn; accountName?: string; review?: boolean }) {
  const { update } = useStore();
  const [picking, setPicking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);
  const setCat = (c: string) => {
    setPicking(false);
    if (c === t.category) return;
    update((d) => ({
      ...d,
      budget_transactions: d.budget_transactions.map((x) => (x.id === t.id ? withCategory(x, c) : x)),
    }));
    const match = ruleTextFor(t.merchant);
    const sc = t.scope;
    Alert.alert('Make it a rule?', `Always put merchants containing “${match}” in ${c}${sc ? ` (${SCOPE_LABEL[sc]})` : ''}? This also updates ones already saved.`, [
      { text: 'Just this one', style: 'cancel' },
      { text: 'Always', onPress: () => update((d) => withRule(d, match, c, sc)) },
    ]);
  };
  const remove = () =>
    update((d) => {
      const txns = d.budget_transactions.filter((x) => x.id !== t.id);
      return {
        ...d,
        budget_transactions: txns,
        budget_accounts: d.budget_accounts.map((a) => (a.id === t.account ? recheck(a, txns) : a)),
      };
    });
  return (
    <View style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
      <Row style={{ justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: C.text }} numberOfLines={1}>
          {t.merchant}
        </Text>
        <Text
          style={{
            fontSize: 15,
            fontWeight: '700',
            color: t.amount < 0 ? C.primary : C.text,
          }}
        >
          {fmtMoney(t.amount)}
        </Text>
      </Row>
      <Row style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
        <Sub>
          {prettyDate(t.date)} · {accountName ?? t.card}
        </Sub>
        {t.pending ? (
          <View
            style={{
              backgroundColor: '#FEF3C7',
              borderRadius: 6,
              paddingHorizontal: 6,
              paddingVertical: 1,
            }}
          >
            <Text style={{ fontSize: 11, color: '#B45309', fontWeight: '700' }}>PENDING</Text>
          </View>
        ) : null}
      </Row>
      <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
        <Pressable
          onPress={() => setPicking(true)}
          style={{
            borderWidth: 1,
            borderColor: C.line,
            borderRadius: 8,
            paddingHorizontal: 10,
            paddingVertical: 5,
          }}
        >
          <Text style={{ fontSize: 13, color: C.text }}>{t.category} ▾</Text>
        </Pressable>
        <ScopeChips value={t.scope} onChange={(sc) => update((d) => setScopeRemember(d, new Set([t.id]), sc))} />
      </Row>
      <Row style={{ justifyContent: 'flex-end', marginTop: 6 }}>
        <Row style={{ gap: 8 }}>
          <Pressable
            onPress={() => (confirm ? remove() : setConfirm(true))}
            hitSlop={8}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: confirm ? C.danger : 'transparent',
            }}
          >
            <Text
              style={{
                fontSize: 13,
                color: confirm ? '#fff' : C.danger,
                fontWeight: '600',
              }}
            >
              {confirm ? 'Tap to confirm' : 'Remove'}
            </Text>
          </Pressable>
          {review ? (
            <Pressable
              disabled={!t.scope}
              onPress={() =>
                update((d) => ({
                  ...d,
                  budget_transactions: acceptTxns(d.budget_transactions, new Set([t.id])),
                }))
              }
              hitSlop={8}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 8,
                backgroundColor: t.scope ? C.primary : C.line,
              }}
            >
              <Text style={{ fontSize: 13, color: t.scope ? '#fff' : C.sub, fontWeight: '700' }}>{t.scope ? '✓ Accept' : 'Pick Personal/Business'}</Text>
            </Pressable>
          ) : null}
        </Row>
      </Row>
      <CategoryPicker visible={picking} title={t.merchant} current={t.category} onPick={setCat} onClose={() => setPicking(false)} />
    </View>
  );
}
