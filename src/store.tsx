import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { addDays, today, weekdayOf } from './calc';
import { forearmsProgram } from './forearms';
import { firstWednesday } from './abs';
import { AppData, DayPlan, DEFAULT_DATA, PlanEaten, ProgramSlot, WeekPlan } from './types';
import { lourdesBack, presetIncome, splitIncome } from './budget';
import { guardLocks } from './lockGuard';

type OldPlanItem = DayPlan[keyof DayPlan] extends (infer I)[] | undefined ? I & { eaten?: boolean; entryId?: string } : never;

/**
 * Older versions planned specific dates. Turn that into the fixed weekly plan: for each weekday,
 * the most recently planned date wins. Ticks become per-date records.
 */
function migratePlan(old: Record<string, Partial<Record<string, OldPlanItem[]>>>): { weekPlan: WeekPlan; planEaten: PlanEaten } {
  const weekPlan: WeekPlan = {};
  const planEaten: PlanEaten = {};
  for (const date of Object.keys(old).sort()) {
    const day: DayPlan = {};
    for (const [meal, items] of Object.entries(old[date] ?? {})) {
      day[meal as keyof DayPlan] = (items ?? []).map(({ eaten, entryId, ...rest }) => {
        if (eaten && entryId) (planEaten[date] ??= {})[rest.id] = entryId;
        return rest;
      });
    }
    if (Object.values(day).some((x) => x?.length)) weekPlan[String(weekdayOf(date))] = day;
  }
  return { weekPlan, planEaten };
}

const KEY = 'diet-app/data/v1';

type Store = {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  replaceAll: (d: AppData) => void;
};

const Ctx = createContext<Store | null>(null);

// Asked for on Tuesday Dec 29: start Forearms on the next workout day (Thursday Dec 31), so Tuesday has no lock or grade.
function startForearmsThursday(f: ProgramSlot): ProgramSlot {
  if (!f.program || f.program.startedOn >= '2026-12-31' || Object.keys(f.log).length) return f;
  return { ...f, program: { ...f.program, startedOn: '2026-12-31' } };
}

function merge(saved: Partial<AppData> & { plan?: Record<string, Partial<Record<string, OldPlanItem[]>>> }): AppData {
  const { plan: oldPlan, ...rest } = saved;
  const migrated = oldPlan && !saved.weekPlan ? migratePlan(oldPlan) : {};
  const out: AppData = {
    ...DEFAULT_DATA,
    ...rest,
    ...migrated,
    profile: { ...DEFAULT_DATA.profile, ...(saved.profile ?? {}) },
    locks: {
      ...DEFAULT_DATA.locks,
      ...(saved.locks ?? {}),
      // The 15-minute workout lock was set to start Dec 26; it now starts Dec 25 (an earlier start is stricter).
      ...(saved.locks?.fifteenFrom === '2026-12-26' ? { fifteenFrom: '2026-12-25' } : {}),
      // One-time: the bedtime lock starts at 9:30 PM to wind down (only moved earlier, never later).
      ...(!saved.bed930 && saved.locks?.bedStart && saved.locks.bedStart > '21:30' ? { bedStart: '21:30' } : {}),
      // One-time, asked for directly (Dec 27, 1 AM): Friday and Saturday nights off, starting that same night.
      ...(!saved.bedFriSat ? { bedOffNights: [5, 6] } : {}),
      // Bike lock (asked for Jan 1, evening): starts the next day, so tonight's Friday 4:30 PM doesn't lock.
      ...(!saved.locks?.bikeFrom ? { bikeFrom: addDays(today(), 1) } : {}),
      // Abs program: week 1 is the first Wednesday on or after the day it shipped (editable on Phone locks).
      ...(!saved.locks?.absStart ? { absStart: firstWednesday() } : {}),
      // One-time, asked for directly (Dec 31): hide Forearms for now, with no lock, starting right away.
      ...(!saved.forearmsHide ? { forearmsHidden: true } : {}),
    },
    forearmsHide: true,
    abs: saved.abs ?? { log: [] },
    bedFriSat: true,
    reps: saved.reps ?? {},
    workSite: saved.workSite ?? '',
    budget_uploads: saved.budget_uploads ?? {},
    budget_settings: { budgets: saved.budget_settings?.budgets ?? {}, categories: saved.budget_settings?.categories ?? [] },
    budget_accounts: saved.budget_accounts ?? [],
    budget_rules: saved.budget_rules ?? [],
    budgetIncomeSet: true,
    // Once: deposits already waiting for review on an income account (RBC chequing) start as Income too.
    budget_transactions: saved.budgetIncomeSet ? (saved.budget_transactions ?? []) : presetIncome(saved.budget_transactions ?? [], saved.budget_accounts ?? []),
    todo: saved.todo ?? {},
    programLog: saved.programLog ?? {},
    // The Forearms program, loaded once from the plan you pasted (Dec 30).
    forearms: startForearmsThursday(saved.forearms ?? { program: forearmsProgram(today()), log: {} }),
    programExtras: saved.programExtras ?? DEFAULT_DATA.programExtras,
    extraSteps: saved.extraSteps ?? {},
    // The built-in soccer workouts used to be added for everyone: take them out once.
    workouts: saved.noSoccer ? (saved.workouts ?? []) : (saved.workouts ?? []).filter((w) => !w.id.startsWith('soccer-')),
    noSoccer: true,
    todoEmail: saved.todoEmail ?? '',
    // One-time, asked for directly (Dec 27): no wake-up alarm on Sunday mornings.
    wake: {
      ...DEFAULT_DATA.wake,
      ...(saved.wake ?? {}),
      ids: saved.wake?.ids ?? {},
      ...(!saved.wakeSunOff ? { offDays: [0] } : {}),
      // One-time, asked for directly (Fri Jan 1, night): no alarm on Saturdays either, starting tomorrow.
      ...(!saved.wakeSatOff ? { offDays: [...new Set([...(saved.wakeSunOff ? (saved.wake?.offDays ?? [0]) : [0]), 6])].sort() } : {}),
    },
    wakeSunOff: true,
    wakeSatOff: true,
    sports: { ...DEFAULT_DATA.sports, ...(saved.sports ?? {}), days: saved.sports?.days ?? {}, noneWeeks: saved.sports?.noneWeeks ?? [] },
    weighEvery30: true,
    bed930: true,
    todo915: true,
    health: { ...DEFAULT_DATA.health, ...(saved.health ?? {}), steps: saved.health?.steps ?? {}, active: saved.health?.active ?? {}, resting: saved.health?.resting ?? {}, sleep: saved.health?.sleep ?? {} },
    reminders: {
      ...DEFAULT_DATA.reminders,
      ...(saved.reminders ?? {}),
      // One-time switch to every 30 min, to leave room for other reminders (iPhone allows 64).
      ...(saved.weighEvery30 ? {} : { weighEvery: 30 }),
      // One-time: the to-do list is due by 9:15 PM so it's sent before the 9:30 PM bedtime lock.
      ...(!saved.todo915 && (saved.reminders?.todoBy ?? '') > '21:15' ? { todoBy: '21:15' } : {}),
      times: { ...DEFAULT_DATA.reminders.times, ...(saved.reminders?.times ?? {}) },
    },
  };
  // Once: the old single "Income" category becomes Business income / Personal income, back in review.
  const split = out.budgetIncomeSplit ? out : { ...splitIncome(out), budgetIncomeSplit: true };
  // Once: anything mentioning Lourdes goes back to review, so it can be put under the Lourdes or New Street rental.
  return split.budgetLourdesBack ? split : { ...split, budgetLourdesBack: true, budget_transactions: lourdesBack(split.budget_transactions) };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => setData(raw ? merge(JSON.parse(raw)) : DEFAULT_DATA))
      .catch(() => setData(DEFAULT_DATA));
  }, []);

  useEffect(() => {
    if (!data) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
    }, 300);
  }, [data]);

  const update = useCallback((fn: (d: AppData) => AppData) => {
    setData((d) => (d ? guardLocks(d, fn(d)) : d));
  }, []);
  const replaceAll = useCallback((d: AppData) => setData((cur) => (cur ? guardLocks(cur, merge(d)) : merge(d))), []);

  if (!data) return null; // splash screen stays up while loading
  return <Ctx.Provider value={{ data, update, replaceAll }}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
