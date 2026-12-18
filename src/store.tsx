import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppData, DEFAULT_DATA } from './types';

const KEY = 'diet-app/data/v1';

type Store = {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  replaceAll: (d: AppData) => void;
};

const Ctx = createContext<Store | null>(null);

function merge(saved: Partial<AppData>): AppData {
  return {
    ...DEFAULT_DATA,
    ...saved,
    profile: { ...DEFAULT_DATA.profile, ...(saved.profile ?? {}) },
    reminders: {
      ...DEFAULT_DATA.reminders,
      ...(saved.reminders ?? {}),
      times: { ...DEFAULT_DATA.reminders.times, ...(saved.reminders?.times ?? {}) },
    },
  };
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
    setData((d) => (d ? fn(d) : d));
  }, []);
  const replaceAll = useCallback((d: AppData) => setData(merge(d)), []);

  if (!data) return null; // splash screen stays up while loading
  return <Ctx.Provider value={{ data, update, replaceAll }}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
