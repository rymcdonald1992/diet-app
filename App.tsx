import * as Notifications from 'expo-notifications';
import { useOtaUpdates } from './src/updates';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfileForm } from './src/components/ProfileForm';
import { C, Card, Sub } from './src/components/ui';
import { applyHealthReading, bikeRideOn, HEALTH_REFRESH_MS, readActiveEnergy, setMorningFrom } from './src/health';
import { bikeDoneOn, bikePlannedOn } from './src/bikePlan';
import { applySportsDays, readSportsDays } from './src/sportsCalendar';
import { syncWake, wakeFrom } from './src/wake';
import { setTabHandler } from './src/nav';
import { applyPendingSelections, syncLocks } from './src/locks';
import { displayToKg, today, toISODate } from './src/calc';
import { ACTION, rescheduleAll } from './src/reminders';
import { FoodsScreen } from './src/screens/FoodsScreen';
import { MeScreen } from './src/screens/MeScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { ProgressScreen } from './src/screens/ProgressScreen';
import { RemindersScreen } from './src/screens/RemindersScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { RepsScreen } from './src/screens/RepsScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { StoreProvider, useStore } from './src/store';
import { autoBackup } from './src/backup';
import { WorkScreen } from './src/screens/WorkScreen';
import { FifteenScreen } from './src/screens/FifteenScreen';
import { ForearmsScreen } from './src/screens/ForearmsScreen';
import { AbsScreen } from './src/screens/AbsScreen';
import { useRideActive } from './src/rideState';

import { VideoPlayerHost } from './src/components/VideoPlayer';
import { BudgetScreen } from './src/screens/BudgetScreen';
import { BudgetLockScreen } from './src/components/BudgetLockScreen';
import { budgetLockFor, BudgetLockState, torontoNow } from './src/budgetLock';
import { logWeight, setTaskDone } from './src/tasks';
import { setMealSkipped } from './src/actions';
import { Meal } from './src/types';
import { addWater, waterServingMl } from './src/water';
import { logBed } from './src/bed';


// The Bike tab's code (and its Bluetooth library) only loads when the tab is first opened.
const LazyBike = React.lazy(() => import('./src/bike/BikeScreen').then((m) => ({ default: m.BikeScreen })));
function BikeTab() {
  return (
    <React.Suspense fallback={<ActivityIndicator style={{ marginTop: 40 }} />}>
      <LazyBike />
    </React.Suspense>
  );
}

const TABS = [
  { key: 'today', label: 'Today', icon: '🍽️', Screen: TodayScreen },
  { key: 'plan', label: 'Plan', icon: '📅', Screen: PlanScreen },
  { key: 'foods', label: 'Foods', icon: '⭐', Screen: FoodsScreen },
  { key: 'shop', label: 'Shop', icon: '🛒', Screen: ShopScreen },
  { key: 'reps', label: 'Reps', icon: '💪', Screen: RepsScreen },
  { key: 'fifteen', label: '15', icon: '⏱️', Screen: FifteenScreen },
  { key: 'forearms', label: 'Forearms', icon: '🦾', Screen: ForearmsScreen },
  { key: 'abs', label: 'Abs', icon: '🔥', Screen: AbsScreen },
  { key: 'bike', label: 'Bike', icon: '🚴', Screen: BikeTab },
  { key: 'progress', label: 'Report card', icon: '📋', Screen: ProgressScreen },
  { key: 'reminders', label: 'Reminders', icon: '🔔', Screen: RemindersScreen },
  { key: 'budget', label: 'Budget', icon: '💳', Screen: BudgetScreen },
  { key: 'work', label: 'Work', icon: '💼', Screen: WorkScreen },
  { key: 'me', label: 'Me', icon: '⚙️', Screen: MeScreen },
] as const;


export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Root />
      </StoreProvider>
      <VideoPlayerHost />
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

function Root() {
  const { data, update } = useStore();
  const insets = useSafeAreaInsets();
  const [tab, setTabRaw] = useState<(typeof TABS)[number]['key']>('today');
  const [workOpened, setWorkOpened] = useState(false);
  const setTab = (k: (typeof TABS)[number]['key']) => {
    if (k === 'work') setWorkOpened(true);
    setTabRaw(k);
  };
  useEffect(() => {
    setTabHandler((k) => {
      const t = TABS.find((x) => x.key === k);
      if (t) setTab(t.key);
    });
    return () => setTabHandler(null);
  });
  useReminderSync();
  useHealthSync();
  useBikeProof();
  useSportsSync();
  useWakeSync();
  useLockSync();
  useAutoBackup();
  useOtaUpdates();
  useNotificationTaps((key) => setTab(key));
  const budgetLock = useBudgetLock();
  const rideActive = useRideActive();

  if (!data.onboarded) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 24, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 30, fontWeight: '800', color: C.text }}>Welcome 👋</Text>
        <Sub style={{ fontSize: 15, marginTop: 6, marginBottom: 16 }}>
          A few details so the app can work out your daily calorie target. You can change these any time.
        </Sub>
        <Card>
          <ProfileForm
            profile={data.profile}
            saveLabel="Get started"
            onSave={(p) => update((d) => ({ ...d, profile: p, onboarded: true }))}
          />
        </Card>
      </ScrollView>
    );
  }

  // Budget upload overdue: the whole app (diet included) is covered by the lock screen until it's done. The Bike tab
  // stays reachable (an iPad has its own data, so it could never clear this lock), and a connected ride is never
  // interrupted; everything else locks as normal once the ride ends.
  if (budgetLock && !rideActive && tab !== 'bike') return <BudgetLockScreen state={budgetLock} onRide={() => setTab('bike')} />;

  // Hidden tabs (Forearms, from the Me tab) drop out of the bar. More than 6 tabs wrap onto two rows.
  const shownTabs = TABS.filter((t) => !(t.key === 'forearms' && data.locks.forearmsHidden));
  const perRow = shownTabs.length > 6 ? Math.ceil(shownTabs.length / 2) : shownTabs.length;
  const tabWidth = `${100 / perRow}%` as const;
  const Screen = (shownTabs.find((t) => t.key === tab) ?? TABS[0]).Screen;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      {/* Work stays mounted once opened, so the site doesn't reload (or log you out) when you switch tabs. */}
      {workOpened && (
        <View style={{ flex: 1, display: tab === 'work' ? 'flex' : 'none' }}>
          <WorkScreen />
        </View>
      )}
      {tab !== 'work' && (
        <View style={{ flex: 1 }}>
          <Screen />
        </View>
      )}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'center',
          rowGap: 6,
          backgroundColor: C.card,
          borderTopWidth: 1,
          borderTopColor: C.line,
          paddingBottom: Math.max(insets.bottom, 8),
          paddingTop: 8,
        }}
      >
        {shownTabs.map((t) => {
          const on = t.key === tab;
          return (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={{ width: tabWidth, alignItems: 'center', paddingVertical: 2 }}>
              <Text style={{ fontSize: 20, opacity: on ? 1 : 0.45 }}>{t.icon}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontSize: 11, marginTop: 2, color: on ? C.primary : C.sub, fontWeight: on ? '700' : '500' }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The budget lock, when it's on and due: re-checked every 30 seconds, whenever the app comes back, and on every change. */
function useBudgetLock(): BudgetLockState | null {
  const { data } = useStore();
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setTick((n) => n + 1));
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, []);
  if (!data.onboarded || !data.locks.budget) return null;
  const state = budgetLockFor(data.budget_uploads, data.budget_accounts, torontoNow());
  return state.status === 'locked' ? state : null;
}

/**
 * Bike days: looks in Apple Health for today's ride (saved there by the iPad, or recorded by the Watch) on launch,
 * coming back to the app and every 5 minutes, until it's found. Finding it clears the 4:30 pm bike lock.
 */
function useBikeProof() {
  const { data, update } = useStore();
  const date = today();
  const need = data.onboarded && !!data.locks.bike && date >= (data.locks.bikeFrom ?? '') && !!bikePlannedOn(date) && !bikeDoneOn(data, date);
  useEffect(() => {
    if (!need) return;
    const run = () =>
      bikeRideOn(date)
        .then((w) => w && update((d) => ({ ...d, bikeDone: { ...(d.bikeDone ?? {}), [date]: w } })))
        .catch(() => {});
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    const timer = setInterval(() => AppState.currentState === 'active' && run(), HEALTH_REFRESH_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [need, date, update]);
}

/** Refreshes Apple Health numbers on launch, whenever the app comes back to the foreground, and every 5 minutes while it’s open. */
/** Keeps the phone's wake-up alarms in step: on start, coming back, and whenever the settings, weigh-ins or steps change. */
function useWakeSync() {
  const { data, update } = useStore();
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  });
  const go = data.onboarded && (data.wake.on || Object.keys(data.wake.ids).length > 0);
  setMorningFrom(data.wake.on ? wakeFrom(data) : null);
  useEffect(() => {
    if (!go) return;
    const run = () =>
      syncWake(latest.current)
        .then((ids) => update((d) => (JSON.stringify(ids) === JSON.stringify(d.wake.ids) ? d : { ...d, wake: { ...d.wake, ids } })))
        .catch(() => {});
    const t = setTimeout(run, 300);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, [go, data.wake.on, data.wake.allowed, data.wake.time, data.wake.steps, data.wake.offDays, data.weighIns, data.wake.morning, update]);
}

/** Re-reads the Apple Calendar sports on start, whenever the app comes back, and every few minutes while it's open. */
function useSportsSync() {
  const { data, update } = useStore();
  const latest = useRef(data.sports);
  useEffect(() => {
    latest.current = data.sports;
  }, [data.sports]);
  const on = data.onboarded && !!data.sports.calendarId;
  useEffect(() => {
    if (!on) return;
    const run = () =>
      readSportsDays(latest.current)
        .then((days) => days && update((d) => applySportsDays(d, days)))
        .catch(() => {});
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    const timer = setInterval(() => AppState.currentState === 'active' && run(), HEALTH_REFRESH_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [on, update]);
}

function useHealthSync() {
  const { data, update } = useStore();
  const connected = data.onboarded && data.health.connected;
  useEffect(() => {
    if (!connected) return;
    const run = () =>
      readActiveEnergy()
        .then((r) => r && update((d) => applyHealthReading(d, r)))
        .catch(() => {});
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    const timer = setInterval(() => AppState.currentState === 'active' && run(), HEALTH_REFRESH_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [connected, update]);
}

/** Keeps Screen Time locks in step with water, weigh-ins and the lock settings (and re-checks on every app open). */
/** Save today's backup once the data is loaded, and again whenever the app comes back if the day has changed. */
function useAutoBackup() {
  const { data } = useStore();
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  });
  const ready = !!data?.onboarded;
  useEffect(() => {
    if (!ready) return;
    const run = () => latest.current && autoBackup(latest.current);
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [ready]);
}

function useLockSync() {
  const { data, update } = useStore();
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  });
  // Easier lock settings that were waiting for today: apply on open / return to the app.
  useEffect(() => {
    const due = () => {
      const p = latest.current.lockPending;
      if (!p || p.from > toISODate(new Date())) return;
      if (p.allowedSelection || p.lockedSelection || p.bannedSelection) {
        applyPendingSelections(p);
        update((d) => ({ ...d, lockPending: d.lockPending && { ...d.lockPending, allowedSelection: undefined, lockedSelection: undefined, bannedSelection: undefined } }));
      }
      update((d) => d); // the store's lock guard applies the rest
    };
    due();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && due());
    return () => sub.remove();
  }, [update]);
  // Lock guard messages ("starts tomorrow" / "a lock is on").
  const noticeAt = data.lockNotice?.at;
  useEffect(() => {
    if (noticeAt && latest.current.lockNotice) Alert.alert('🔒 Phone locks', latest.current.lockNotice.text);
  }, [noticeAt]);
  const riding = useRideActive(); // locks wait during a bike ride and re-apply when it ends
  useEffect(() => {
    if (!data.onboarded) return;
    const t = setTimeout(() => syncLocks(latest.current).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [riding, data.onboarded, data.water, data.weighIns, data.reps, data.locks, data.reminders.waterTimes, data.reminders.weighStart, data.reminders.weighEnd, data.reminders.creatineTimes, data.tasksDone, data.profile.waterGoalMl, data.program, data.programLog, data.forearms, data.abs, data.fifteenAlt, data.bikeDone, data.rides, data.reminders.rx, data.reminders.rxTime, data.reminders.rxStart, data.health.steps, data.extraSteps, data.workouts, data.sports, data.budget_uploads, data.budget_accounts]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncLocks(latest.current).catch(() => {}));
    return () => sub.remove();
  }, []);
}

/** Keeps scheduled notifications in step with the plan, shopping list and reminder settings. */
type TabKey = (typeof TABS)[number]['key'];

/**
 * Notification taps and buttons:
 * - "✅ Did it" / "✅ Ate it" ticks the task off for the day the alert was for, then shows Today.
 * - "⚖️ Log weight" saves the number typed into the alert.
 * - A plain tap jumps to the tab in data.open (e.g. the weigh-in alert opens Progress).
 */
function useNotificationTaps(open: (key: TabKey) => void) {
  const { update } = useStore();
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });
  useEffect(() => {
    const goTo = (key: unknown) => {
      if (typeof key === 'string' && TABS.some((t) => t.key === key)) openRef.current(key as TabKey);
    };
    const handle = (r: Notifications.NotificationResponse | null) => {
      if (!r) return;
      const data = r.notification.request.content.data ?? {};
      const date = toISODate(new Date(r.notification.date || Date.now()));
      if (r.actionIdentifier === ACTION.done && typeof data.task === 'string') {
        const task = data.task;
        update((d) => setTaskDone(d, date, task, true));
        goTo('today');
      } else if (r.actionIdentifier === ACTION.skip && typeof data.task === 'string' && data.task.startsWith('meal:')) {
        const meal = data.task.slice(5) as Meal;
        update((d) => setMealSkipped(d, date, meal, true));
        goTo('today');
      } else if (r.actionIdentifier === ACTION.inBed) {
        update((d) => logBed(d, new Date()));
        goTo('today');
      } else if (r.actionIdentifier === ACTION.drank) {
        update((d) => addWater(d, date, waterServingMl(d)));
        goTo('today');
      } else if (r.actionIdentifier === ACTION.logWeight) {
        const v = parseFloat((r.userText ?? '').replace(',', '.').replace(/[^0-9.]/g, ''));
        if (v > 0) update((d) => logWeight(d, date, displayToKg(v, d.profile.units)));
        goTo('progress');
      } else {
        goTo(data.open);
      }
      // Handled: don't act on the same response again next launch.
      try {
        Notifications.clearLastNotificationResponse();
      } catch {}
    };
    // The app may have been launched by the tap (cold start) …
    Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
    // … or already be running.
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, [update]);
}

function useReminderSync() {
  const { data } = useStore();
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sync = () => {
    if (!latest.current.onboarded) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      rescheduleAll(latest.current).catch(() => {});
    }, 1500);
  };

  useEffect(sync, [data.weekPlan, data.planEaten, data.mealsSkipped, data.reminders, data.customReminders, data.shopChecked, data.shopExtras, data.weighIns, data.tasksDone, data.water, data.workouts, data.profile, data.bedLog, data.todo, data.onboarded]);

  // Re-plan the rolling 7-day window whenever the app comes back to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => sub.remove();
  }, []);
}
