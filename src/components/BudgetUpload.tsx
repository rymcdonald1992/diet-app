import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { pickBudgetShots, readBudgetShot, ScanError } from '../ai';
import { addImageRows, allCategories, checkBalance, cleanRow, CleanTxn, recordUpload } from '../budget';
import { torontoNow } from '../budgetLock';
import { useStore } from '../store';
import { BudgetAccount } from '../types';
import { Button, C, Sub } from './ui';

type Summary = { read: number; added: number; dup: number; failed: number; images: number; error?: string };

/**
 * "Upload screenshots" for one account: pick one or more transaction-list screenshots, read each with Claude (one per call),
 * save new transactions and skip ones already recorded. Today counts as uploaded only if at least one valid
 * transaction was read. The images aren't kept.
 */
export function BudgetUpload({ account, big }: { account: BudgetAccount; big?: boolean }) {
  const { data, update } = useStore();
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  });
  const [progress, setProgress] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);

  const run = async () => {
    setSummary(null);
    let shots;
    try {
      shots = await pickBudgetShots(10);
    } catch {
      setSummary({ read: 0, added: 0, dup: 0, failed: 0, images: 0, error: 'Couldn’t open your photos.' });
      return;
    }
    if (!shots.length) return;
    const ymd = torontoNow().ymd;
    const cats = allCategories(latest.current.budget_settings);
    // A running copy, so the counts match exactly what gets saved (same duplicate screening as the store update).
    let working = latest.current.budget_transactions;
    const sum: Summary = { read: 0, added: 0, dup: 0, failed: 0, images: shots.length };
    let lastError: string | undefined;
    let balance: number | null = null; // from the first screenshot that shows one (the top of the list)
    let firstDate: string | null = null;
    for (let i = 0; i < shots.length; i++) {
      setProgress(`Reading screenshot ${i + 1} of ${shots.length}`);
      try {
        const read = await readBudgetShot(shots[i], ymd, cats, account);
        if (balance === null && read.balance !== null) balance = read.balance;
        const rows = read.rows.map((x) => cleanRow(x, account, cats)).filter((x): x is CleanTxn => !!x);
        for (const r of rows) if (!firstDate || r.date < firstDate) firstDate = r.date;
        const nowIso = new Date().toISOString();
        const rules = latest.current.budget_rules;
        const res = addImageRows(working, rows, rules, nowIso);
        working = res.txns;
        sum.read += res.result.read;
        sum.added += res.result.added;
        sum.dup += res.result.dup;
        if (rows.length) update((d) => ({ ...d, budget_transactions: addImageRows(d.budget_transactions, rows, d.budget_rules, nowIso).txns }));
      } catch (e) {
        sum.failed++;
        lastError = e instanceof ScanError ? e.message : 'Something went wrong reading that screenshot.';
      }
    }
    // Only a screenshot with at least one real transaction counts as today's upload.
    if (sum.read > 0) {
      const nowIso = new Date().toISOString();
      const files = shots.length - sum.failed;
      update((d) => ({ ...d, budget_uploads: recordUpload(d.budget_uploads, ymd, account.id, files, sum.added, nowIso) }));
    }
    // Balance check: what the app says vs what the saved transactions add up to.
    if (balance !== null) {
      const b = balance;
      const fd = firstDate;
      const nowIso = new Date().toISOString();
      update((d) => ({ ...d, budget_accounts: d.budget_accounts.map((a) => (a.id === account.id ? checkBalance(a, d.budget_transactions, b, fd, nowIso) : a)) }));
    }
    setProgress(null);
    setSummary({ ...sum, error: sum.read === 0 ? (lastError ?? 'No transactions found in those screenshots, so today isn’t counted yet.') : lastError });
  };

  return (
    <View>
      <Button title={progress ? 'Reading…' : `📸 Upload ${account.name} screenshots`} onPress={run} disabled={!!progress} style={big ? { paddingVertical: 16 } : undefined} />
      {progress ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
          <ActivityIndicator color={C.primary} />
          <Text style={{ color: C.text, fontSize: 15 }}>{progress}</Text>
        </View>
      ) : null}
      {summary ? (
        <View style={{ marginTop: 10, backgroundColor: summary.read > 0 ? C.primarySoft : C.dangerSoft, borderRadius: 10, padding: 10 }}>
          {summary.read > 0 ? (
            <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>
              ✅ Read {summary.read} transaction{summary.read === 1 ? '' : 's'}: {summary.added} new, {summary.dup} already recorded
              {summary.failed ? `, ${summary.failed} screenshot${summary.failed === 1 ? '' : 's'} failed` : ''}.
            </Text>
          ) : (
            <Text style={{ color: C.danger, fontSize: 15, fontWeight: '600' }}>
              {summary.failed ? `${summary.failed} of ${summary.images} screenshot${summary.images === 1 ? '' : 's'} failed. ` : ''}
              {summary.error}
            </Text>
          )}
          {summary.read > 0 && summary.error ? <Sub style={{ marginTop: 4 }}>{summary.error}</Sub> : null}
        </View>
      ) : null}
    </View>
  );
}
