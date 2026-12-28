// Budget lock rule, in Toronto time (never UTC). Self-contained so it can be tested with Node directly.
//   - Uploaded today → unlocked.
//   - Else 6:30 pm or later → locked.
//   - Else uploaded at least once before, but not yesterday → locked (a missed day carries over to the next morning).
//   - Else → unlocked, "Due by 6:30 pm".

export const BUDGET_DUE_MIN = 18 * 60 + 30; // 6:30 pm
export const BUDGET_TZ = 'America/Toronto';

export type BudgetLockState = {
  status: 'uploaded' | 'due' | 'locked';
  pill: string; // "Uploaded today" | "Due by 6:30 pm" | "Locked"
  reason: string;
};

/** Today's date (YYYY-MM-DD) and minutes past midnight in Toronto. */
export function torontoNow(now: Date = new Date()): { ymd: string; mins: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: BUDGET_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const hour = Number(get('hour')) % 24;
    const minute = Number(get('minute'));
    const ymd = `${get('year')}-${get('month')}-${get('day')}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(ymd) && Number.isFinite(hour) && Number.isFinite(minute)) return { ymd, mins: hour * 60 + minute };
  } catch {}
  // No time zone support: fall back to the phone's clock (the same thing at home).
  const p = (n: number) => String(n).padStart(2, '0');
  return { ymd: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`, mins: now.getHours() * 60 + now.getMinutes() };
}

/** The calendar day before a YYYY-MM-DD date. */
export function dayBefore(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

type UploadRec = { accounts?: string[] } | undefined;

/**
 * Days that count as uploaded: every account has been uploaded that day. Accounts added later don't count against
 * earlier days (an account is due from the day it was added). Older records without a per-account list count as done.
 */
export function completeDays(uploads: Record<string, UploadRec>, accounts: { id: string; added?: string }[]): Record<string, true> {
  const out: Record<string, true> = {};
  for (const [ymd, rec] of Object.entries(uploads)) {
    if (!rec) continue;
    if (!rec.accounts) {
      out[ymd] = true;
      continue;
    }
    const due = accounts.filter((a) => (a.added ?? '') <= ymd);
    if (due.length ? due.every((a) => rec.accounts!.includes(a.id)) : rec.accounts.length > 0) out[ymd] = true;
  }
  return out;
}

/** Accounts still to upload today. */
export function missingToday(uploads: Record<string, UploadRec>, accounts: { id: string; name: string; added?: string }[], ymd: string): string[] {
  const done = uploads[ymd]?.accounts ?? [];
  return accounts.filter((a) => (a.added ?? '') <= ymd && !done.includes(a.id)).map((a) => a.name);
}

/** The lock state for the given Toronto date and time, from the days that count as uploaded (see completeDays). */
export function budgetLockState(uploads: Record<string, unknown>, now: { ymd: string; mins: number }): BudgetLockState {
  if (uploads[now.ymd]) return { status: 'uploaded', pill: 'Uploaded today', reason: 'Today’s screenshots are uploaded.' };
  if (now.mins >= BUDGET_DUE_MIN)
    return { status: 'locked', pill: 'Locked', reason: 'It’s past 6:30 pm and today’s budget screenshots aren’t uploaded yet.' };
  const ever = Object.keys(uploads).some((k) => !!uploads[k] && k < now.ymd);
  if (ever && !uploads[dayBefore(now.ymd)])
    return { status: 'locked', pill: 'Locked', reason: 'Yesterday’s budget upload was missed. Upload today’s screenshots to unlock.' };
  return { status: 'due', pill: 'Due by 6:30 pm', reason: 'Upload today’s screenshots by 6:30 pm.' };
}

/** The lock state counting a day only once every account is uploaded, with the accounts still to do in the reason. */
export function budgetLockFor(
  uploads: Record<string, UploadRec>,
  accounts: { id: string; name: string; added?: string }[],
  now: { ymd: string; mins: number },
): BudgetLockState {
  const st = budgetLockState(completeDays(uploads, accounts), now);
  if (st.status === 'uploaded') return st;
  const left = missingToday(uploads, accounts, now.ymd);
  return left.length && uploads[now.ymd] ? { ...st, reason: `${st.reason} Still to upload: ${left.join(', ')}.` } : st;
}
