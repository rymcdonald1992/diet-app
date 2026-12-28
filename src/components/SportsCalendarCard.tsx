import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { prettyDate, today } from '../calc';
import {
  applySportsDays,
  CalAccess,
  calendarAccess,
  createSportsCalendar,
  listCalendars,
  mondayOf,
  readSportsDays,
  weekPlanned,
  weekSports,
} from '../sportsCalendar';
import { useStore } from '../store';
import { SportsCal } from '../types';
import { Button, C, Card, Field, H, Row, Sub } from './ui';

/** Hook: re-read the sports calendar now, from anywhere (Me tab, lock banner). */
export function useRefreshSports() {
  const { data, update } = useStore();
  return useCallback(async () => {
    const days = await readSportsDays(data.sports).catch(() => null);
    if (days) update((d) => applySportsDays(d, days));
    return !!days;
  }, [data.sports, update]);
}

/** Says this week has no sports (for the Monday lock); tapping again undoes it. */
export function useNoSportsThisWeek() {
  const { data, update } = useStore();
  const mon = mondayOf(today());
  const on = data.sports.noneWeeks.includes(mon);
  const toggle = () =>
    update((d) => ({
      ...d,
      sports: { ...d.sports, noneWeeks: on ? d.sports.noneWeeks.filter((w) => w !== mon) : [...d.sports.noneWeeks.filter((w) => w >= mondayOf(today())), mon] },
    }));
  return { on, toggle };
}

export function SportsCalendarCard() {
  const { data, update } = useStore();
  const s = data.sports;
  const [access, setAccess] = useState<CalAccess | null>(null);
  const [cals, setCals] = useState<{ id: string; title: string; color: string }[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshSports();
  const none = useNoSportsThisWeek();
  const set = (p: Partial<SportsCal>) => update((d) => ({ ...d, sports: { ...d.sports, ...p } }));

  useEffect(() => {
    calendarAccess().then(setAccess);
  }, []);

  // Show your calendars straight away when there's one to pick.
  useEffect(() => {
    if (access === 'granted' && (picking || !s.calendarId) && !cals) listCalendars().then(setCals, () => setCals([]));
  }, [access, picking, s.calendarId, cals]);

  const loadCals = async () => {
    const list = await listCalendars().catch(() => []);
    setCals(list);
    return list;
  };

  const connect = async () => {
    setBusy(true);
    const a = await calendarAccess(true);
    setAccess(a);
    if (a === 'granted') {
      // Always let you pick: iPhone only offers access to every calendar, but only the one you pick is read.
      await loadCals();
      setPicking(true);
    } else if (a === 'denied') {
      Alert.alert('Calendar access is off', 'Turn it on in the Settings app: Privacy & Security, Calendars, My Diet, Full Access.');
    }
    setBusy(false);
  };

  const choose = (c: { id: string; title: string }) => {
    update((d) => ({ ...d, sports: { ...d.sports, calendarId: c.id, calendarName: c.title, days: {} } }));
    setPicking(false);
  };

  // Pull this week's events once a calendar is chosen (and whenever it changes).
  useEffect(() => {
    if (s.calendarId && access === 'granted') refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.calendarId, s.words, access]);

  const create = async () => {
    setBusy(true);
    try {
      const c = await createSportsCalendar();
      if (c) {
        choose(c);
        Alert.alert('Sports calendar added', 'It’s in the Calendar app now. Add each game or practice to it, and My Diet will see it.');
      }
    } catch {
      Alert.alert('Couldn’t add it', 'Make it yourself in the Calendar app (Calendars, Add Calendar, name it Sports), then pick it here.');
    }
    setBusy(false);
  };

  const week = weekSports(data);
  const planned = weekPlanned(data);

  return (
    <Card>
      <H>📅 Sports calendar</H>
      <Sub style={{ marginBottom: 8 }}>
        Pick the Apple Calendar your sports are in. Every event in it counts as a sport that day: no walk lock that day. On Mondays the phone locks until this week’s sports are in it.
      </Sub>

      {access === 'unavailable' ? (
        <Sub>Needs the newest version of My Diet from TestFlight.</Sub>
      ) : access !== 'granted' ? (
        busy ? <ActivityIndicator /> : <Button title="Connect Apple Calendar" onPress={connect} />
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
            <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>Calendar: {s.calendarId ? s.calendarName || 'Sports' : 'not picked yet'}</Text>
            <Button small kind="ghost" title={picking ? 'Cancel' : 'Change'} onPress={() => (picking ? setPicking(false) : loadCals().then(() => setPicking(true)))} />
          </Row>
          {picking || !s.calendarId ? (
            <View style={{ marginVertical: 6 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>Which calendar has your sports?</Text>
              <Sub style={{ marginBottom: 4 }}>Tap it. My Diet only reads that one, so work meetings in your other calendars are ignored.</Sub>
              {(cals ?? []).map((c) => (
                <Pressable key={c.id} onPress={() => choose(c)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.color }} />
                  <Text style={{ color: C.text, fontSize: 15, fontWeight: c.id === s.calendarId ? '700' : '400' }}>
                    {c.title}
                    {c.id === s.calendarId ? ' ✓' : ''}
                  </Text>
                </Pressable>
              ))}
              {cals && !cals.some((c) => c.title.trim().toLowerCase() === 'sports') ? (
                busy ? <ActivityIndicator /> : <Button kind="ghost" title="＋ Make a Sports calendar" onPress={create} style={{ marginTop: 6 }} />
              ) : null}
              {!cals ? <Button kind="ghost" title="Show my calendars" onPress={loadCals} /> : null}
            </View>
          ) : null}

          {s.calendarId ? (
            <>
              <Field
                label="Only events with these words (optional)"
                placeholder="e.g. soccer, hockey, gym (blank = every event)"
                value={s.words}
                onChangeText={(t) => set({ words: t })}
                autoCapitalize="none"
              />
              <Text style={{ fontSize: 15, fontWeight: '700', color: C.text, marginTop: 10 }}>This week</Text>
              {week.map((d) => (
                <Row key={d.date} style={{ justifyContent: 'space-between', paddingVertical: 3 }}>
                  <Text style={{ color: d.date === today() ? C.primary : C.text, fontWeight: d.date === today() ? '700' : '400', width: 110 }}>
                    {prettyDate(d.date)}
                  </Text>
                  <Text style={{ color: d.titles.length ? C.text : C.sub, flex: 1, textAlign: 'right' }}>
                    {d.titles.length ? d.titles.join(', ') : 'No sport: walk day'}
                  </Text>
                </Row>
              ))}
              <Sub style={{ marginTop: 6 }}>
                {planned ? '✅ This week is planned.' : '⚠️ Nothing in the calendar this week yet.'}
                {s.syncedAt ? ` Checked ${new Date(s.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : ''}
              </Sub>
              <Row style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <Button small kind="ghost" title="🔄 Check calendar" onPress={refresh} />
                <Button small kind={none.on ? 'primary' : 'ghost'} title={none.on ? '✓ No sports this week' : 'No sports this week'} onPress={none.toggle} />
              </Row>
            </>
          ) : null}
        </>
      )}
    </Card>
  );
}
