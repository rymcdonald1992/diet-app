import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfileForm } from './src/components/ProfileForm';
import { C, Card, Sub } from './src/components/ui';
import { readActiveEnergy } from './src/health';
import { rescheduleAll } from './src/reminders';
import { MeScreen } from './src/screens/MeScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { ProgressScreen } from './src/screens/ProgressScreen';
import { RemindersScreen } from './src/screens/RemindersScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { StoreProvider, useStore } from './src/store';

const TABS = [
  { key: 'today', label: 'Today', icon: '🍽️', Screen: TodayScreen },
  { key: 'plan', label: 'Plan', icon: '📅', Screen: PlanScreen },
  { key: 'shop', label: 'Shop', icon: '🛒', Screen: ShopScreen },
  { key: 'progress', label: 'Progress', icon: '🔥', Screen: ProgressScreen },
  { key: 'reminders', label: 'Reminders', icon: '🔔', Screen: RemindersScreen },
  { key: 'me', label: 'Me', icon: '⚙️', Screen: MeScreen },
] as const;

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Root />
      </StoreProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

function Root() {
  const { data, update } = useStore();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('today');
  useReminderSync();
  useHealthSync();
  useNotificationTaps((key) => setTab(key));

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

  const Screen = TABS.find((t) => t.key === tab)!.Screen;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      <View style={{ flex: 1 }}>
        <Screen />
      </View>
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: C.card,
          borderTopWidth: 1,
          borderTopColor: C.line,
          paddingBottom: Math.max(insets.bottom, 8),
          paddingTop: 8,
        }}
      >
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ fontSize: 20, opacity: on ? 1 : 0.45 }}>{t.icon}</Text>
              <Text style={{ fontSize: 10, marginTop: 2, color: on ? C.primary : C.sub, fontWeight: on ? '700' : '500' }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Refreshes Apple Health numbers on launch and whenever the app comes back to the foreground. */
function useHealthSync() {
  const { data, update } = useStore();
  const connected = data.onboarded && data.health.connected;
  useEffect(() => {
    if (!connected) return;
    const run = () =>
      readActiveEnergy()
        .then((r) => r && update((d) => ({ ...d, health: { ...d.health, ...r, updatedAt: new Date().toISOString() } })))
        .catch(() => {});
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [connected, update]);
}

/** Keeps scheduled notifications in step with the plan, shopping list and reminder settings. */
type TabKey = (typeof TABS)[number]['key'];

/** Tapping a notification that carries data.open (e.g. the weigh-in reminder) jumps to that tab. */
function useNotificationTaps(open: (key: TabKey) => void) {
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });
  useEffect(() => {
    const handle = (r: Notifications.NotificationResponse | null) => {
      const key = r?.notification.request.content.data?.open;
      if (typeof key === 'string' && TABS.some((t) => t.key === key)) openRef.current(key as TabKey);
    };
    // The app may have been launched by the tap (cold start) …
    Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
    // … or already be running.
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, []);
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

  useEffect(sync, [data.weekPlan, data.planEaten, data.reminders, data.customReminders, data.shopChecked, data.shopExtras, data.weighIns, data.onboarded]);

  // Re-plan the rolling 7-day window whenever the app comes back to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => sub.remove();
  }, []);
}
