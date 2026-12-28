// Undo for the Budget tab: remembers the budget data before each change (accept, category, remove, upload…) while the
// app is open, so a double tap can be taken back. Only budget data is restored; diet data is never touched.
import { AppData } from './types';

type Snap = Pick<AppData, 'budget_transactions' | 'budget_rules' | 'budget_settings' | 'budget_accounts' | 'budget_uploads'>;
const KEYS = ['budget_transactions', 'budget_rules', 'budget_settings', 'budget_accounts', 'budget_uploads'] as const;
const MAX = 30;

const history: Snap[] = [];
let last: Snap | null = null;
let restoring = false;

const snap = (d: AppData): Snap => ({
  budget_transactions: d.budget_transactions,
  budget_rules: d.budget_rules,
  budget_settings: d.budget_settings,
  budget_accounts: d.budget_accounts,
  budget_uploads: d.budget_uploads,
});
const same = (a: Snap, b: Snap) => KEYS.every((k) => a[k] === b[k]);

/** Call on every render of the Budget tab: notes the previous state whenever the budget data has changed. */
export function trackBudget(d: AppData): void {
  const cur = snap(d);
  if (last && !same(last, cur)) {
    if (restoring) restoring = false;
    else {
      history.push(last);
      if (history.length > MAX) history.shift();
    }
  }
  last = cur;
}

export const canUndo = () => history.length > 0;

/** Put the budget data back to how it was before the last change. */
export function undoBudget(update: (fn: (d: AppData) => AppData) => void): void {
  const prev = history.pop();
  if (!prev) return;
  restoring = true;
  update((d) => ({ ...d, ...prev }));
}
