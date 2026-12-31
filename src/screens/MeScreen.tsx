import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { ProfileForm } from '../components/ProfileForm';
import { Button, C, Card, Field, H, Row, s, Sub } from '../components/ui';
import { calorieTarget, dailyBurn, macroTargets, ML_PER_OZ, num, prettyDate, today } from '../calc';
import { WorkoutsCard } from '../components/WorkoutsCard';
import { SportsCalendarCard } from '../components/SportsCalendarCard';
import { HealthCard } from '../components/HealthCard';
import { BurnCompareCard } from '../components/BurnCompareCard';
import { DB_CREDIT } from '../foodDb';
import { checkForUpdateNow, restartIntoUpdate, updateDetails, versionLabel } from '../updates';
import { clearApiKey, getApiKey, setApiKey } from '../ai';
import { useStore } from '../store';
import { DEFAULT_DATA } from '../types';
import { autoBackup, BackupInfo, listBackups, readBackup, shareBackup } from '../backup';

export function MeScreen() {
  const { data, update, replaceAll } = useStore();
  const p = data.profile;
  const target = macroTargets(data, today());
  const typical = calorieTarget(data);
  const [editProfile, setEditProfile] = useState(false);
  const [newHabit, setNewHabit] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [checking, setChecking] = useState(false);
  const [updateStatus, setUpdateStatus] = useState('');
  const [keyText, setKeyText] = useState('');
  useEffect(() => {
    getApiKey().then((k) => setHasKey(!!k)).catch(() => {});
  }, []);
  const [override, setOverride] = useState(p.calorieOverride ? String(p.calorieOverride) : '');
  const [stepGoalText, setStepGoalText] = useState(String(p.stepGoal));
  const [proteinText, setProteinText] = useState(String(p.proteinMinG));
  const [waterGoalText, setWaterGoalText] = useState(
    String(p.units === 'imperial' ? Math.round(p.waterGoalMl / ML_PER_OZ) : p.waterGoalMl)
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <H>🎯 Today’s targets</H>
        <Text style={{ fontSize: 30, fontWeight: '800', color: C.text }}>{target.calories} cal</Text>
        <Sub>
          Protein {target.protein}g · Carbs {target.carbs}g · Fat {target.fat}g
        </Sub>
        <Sub style={{ marginTop: 6 }}>
          {p.calorieOverride
            ? ''
            : data.health.connected
              ? `Today’s burn so far (full-day resting + today’s steps) minus your weekly-loss goal, so it goes up as you move. A typical day lately: ${typical} cal. `
              : ''}
          You burn about {Math.round(dailyBurn(data).kcal)} cal/day on average{dailyBurn(data).fromHealth ? ' (resting + your step-based active calories)' : ' (estimated from your activity level)'}.
          {p.calorieOverride ? ' Using your custom target.' : ''}
        </Sub>
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Custom calorie target (optional)"
            value={override}
            onChangeText={setOverride}
            keyboardType="number-pad"
            placeholder={String(calorieTarget({ ...data, profile: { ...p, calorieOverride: null } }))}
          />
          <Button
            small
            title="Set"
            onPress={() => update((d) => ({ ...d, profile: { ...d.profile, calorieOverride: num(override) || null } }))}
          />
        </Row>
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Daily water goal (1 gallon = 128 oz)"
            value={waterGoalText}
            onChangeText={setWaterGoalText}
            keyboardType="number-pad"
            suffix={p.units === 'imperial' ? 'oz' : 'ml'}
          />
          <Button
            small
            title="Set"
            onPress={() => {
              const v = num(waterGoalText);
              if (v > 0) update((d) => ({ ...d, profile: { ...d.profile, waterGoalMl: p.units === 'imperial' ? v * ML_PER_OZ : v } }));
            }}
          />
        </Row>
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Protein: at least"
            value={proteinText}
            onChangeText={setProteinText}
            keyboardType="number-pad"
            suffix="g / day"
          />
          <Button
            small
            title="Set"
            onPress={() => {
              const v = Math.round(num(proteinText));
              if (v >= 0) update((d) => ({ ...d, profile: { ...d.profile, proteinMinG: v } }));
            }}
          />
        </Row>
        <Row style={{ gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Daily steps goal"
            value={stepGoalText}
            onChangeText={setStepGoalText}
            keyboardType="number-pad"
          />
          <Button
            small
            title="Set"
            onPress={() => {
              const v = Math.round(num(stepGoalText));
              if (v > 0) update((d) => ({ ...d, profile: { ...d.profile, stepGoal: v } }));
            }}
          />
        </Row>
        <Button kind="ghost" title={editProfile ? 'Close profile' : 'Edit my stats & goal'} onPress={() => setEditProfile(!editProfile)} style={{ marginTop: 12 }} />
        {editProfile && (
          <ProfileForm
            profile={p}
            onSave={(np) => {
              update((d) => ({ ...d, profile: np }));
              setEditProfile(false);
            }}
          />
        )}
      </Card>

      <SportsCalendarCard />

      <WorkoutsCard />

      <HealthCard />
      <BurnCompareCard />

      <Card>
        <H>✅ Daily habits</H>
        {p.habits.map((h) => (
          <Row key={h} style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
            <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>{h}</Text>
            <Pressable
              onPress={() => update((d) => ({ ...d, profile: { ...d.profile, habits: d.profile.habits.filter((x) => x !== h) } }))}
              hitSlop={10}
            >
              <Text style={{ color: C.sub, fontSize: 18 }}>✕</Text>
            </Pressable>
          </Row>
        ))}
        <Row style={{ gap: 8, marginTop: 8 }}>
          <View style={[s.inputWrap, { flex: 1 }]}>
            <TextInput style={s.input} placeholder="New habit" placeholderTextColor="#9CA3AF" value={newHabit} onChangeText={setNewHabit} />
          </View>
          <Button
            small
            title="Add"
            disabled={!newHabit.trim() || p.habits.includes(newHabit.trim())}
            onPress={() => {
              update((d) => ({ ...d, profile: { ...d.profile, habits: [...d.profile.habits, newHabit.trim()] } }));
              setNewHabit('');
            }}
          />
        </Row>
      </Card>

      <Card>
        <H>🤖 AI scanning</H>
        {hasKey ? (
          <>
            <Sub>API key saved ✓ (kept in your iPhone’s Keychain). Use 📷 Scan nutrition label in + New food or Enter manually, and 📷 Scan recipe photo in 🍳 + New recipe.</Sub>
            <Button
              small
              kind="ghost"
              title="Remove key"
              style={{ marginTop: 10, alignSelf: 'flex-start' }}
              onPress={() =>
                Alert.alert('Remove API key?', 'Recipe scanning stops working until you add a key again.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => clearApiKey().then(() => setHasKey(false)) },
                ])
              }
            />
          </>
        ) : (
          <>
            <Sub style={{ marginBottom: 8 }}>
              Paste an API key from console.anthropic.com → API Keys. Each recipe photo costs about 3–5¢ of your Console credit; a nutrition label about 1–2¢.
            </Sub>
            <View style={s.inputWrap}>
              <TextInput
                style={s.input}
                value={keyText}
                onChangeText={setKeyText}
                placeholder="sk-ant-…"
                placeholderTextColor="#9CA3AF"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <Button
              small
              title="Save key"
              style={{ marginTop: 10, alignSelf: 'flex-start' }}
              onPress={async () => {
                const k = keyText.trim();
                if (!k.startsWith('sk-ant-')) {
                  Alert.alert('That doesn’t look like a key', 'Claude API keys start with sk-ant-.');
                  return;
                }
                await setApiKey(k);
                setKeyText('');
                setHasKey(true);
              }}
            />
          </>
        )}
      </Card>

      <Card>
        <H>🗂️ Tabs</H>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>🦾 Forearms</Text>
            <Sub>{data.locks.forearmsHidden ? 'Hidden: no tab, no lock, no report card line. Your sets are kept.' : 'Shown, with its lock and report card line.'}</Sub>
            {data.lockPending?.locks?.forearmsHidden ? <Sub>Hiding it applies tomorrow (it turns a lock off).</Sub> : null}
          </View>
          <Switch
            value={!data.locks.forearmsHidden}
            onValueChange={(v) => update((d) => ({ ...d, locks: { ...d.locks, forearmsHidden: !v } }))}
            trackColor={{ true: C.primary }}
          />
        </Row>
      </Card>

      <Card>
        <H>💾 Your data</H>
        <BackupSection />
        <Sub style={{ marginBottom: 10 }}>{DB_CREDIT} Barcode data: Open Food Facts (openfoodfacts.org), ODbL.</Sub>
        <Sub>{versionLabel()}</Sub>
        {updateDetails() ? <Sub style={{ fontSize: 12 }}>{updateDetails()}</Sub> : null}
        <Row style={{ gap: 8, marginTop: 6, marginBottom: 10, flexWrap: 'wrap' }}>
          <Button
            small
            kind="ghost"
            title={checking ? 'Checking…' : 'Check for updates'}
            disabled={checking}
            onPress={async () => {
              setChecking(true);
              const r = await checkForUpdateNow();
              setChecking(false);
              setUpdateStatus(r.status);
              if (r.ready)
                Alert.alert('Update ready', 'Restart into the new version now?', [
                  { text: 'Later', style: 'cancel' },
                  { text: 'Restart now', onPress: () => restartIntoUpdate().catch(() => {}) },
                ]);
            }}
          />
        </Row>
        {updateStatus ? <Sub style={{ marginBottom: 10, fontSize: 12 }}>{updateStatus}</Sub> : null}
        <Button
          kind="danger"
          title="Erase everything"
          style={{ marginTop: 8 }}
          onPress={() =>
            Alert.alert('Erase all data?', 'This deletes your logs, plans, foods and weigh-ins.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Erase', style: 'destructive', onPress: () => replaceAll(DEFAULT_DATA) },
            ])
          }
        />
      </Card>
    </ScrollView>
  );
}

/** Automatic daily backups: when the last one was saved, save a copy to Files / iCloud Drive, restore an earlier day. */
function BackupSection() {
  const { data, replaceAll } = useStore();
  const [list, setList] = useState<BackupInfo[]>(() => listBackups());
  const [showAll, setShowAll] = useState(false);
  const refresh = () => setList(listBackups());
  const restore = (b: BackupInfo) => {
    let d;
    try {
      d = readBackup(b);
    } catch (e) {
      Alert.alert('Couldn’t read that backup', e instanceof Error ? e.message : String(e));
      return;
    }
    Alert.alert(
      `Restore ${prettyDate(b.date)}?`,
      'Everything goes back to how it was that day: logs, plans, foods and weigh-ins. (Phone lock settings that would make locks easier still wait until tomorrow.) Today’s data is backed up first.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => {
            autoBackup(data, true);
            replaceAll(d);
            refresh();
          },
        },
      ],
    );
  };
  const last = list[0];
  return (
    <View style={{ marginBottom: 10 }}>
      <Sub style={{ marginBottom: 6 }}>
        Everything is stored on this phone. A backup is saved automatically every day and the last 30 days are kept; they’re included in
        your iPhone’s iCloud Backup when that’s on (Settings → your name → iCloud → iCloud Backup).
      </Sub>
      <Text style={{ color: C.text, fontSize: 15, marginBottom: 6 }}>
        {last ? `✅ Last backup: ${prettyDate(last.date)} · ${list.length} saved` : 'No backups yet: the first one saves today.'}
      </Text>
      <Row style={{ gap: 8, flexWrap: 'wrap' }}>
        <Button
          small
          kind="ghost"
          title="📤 Save a copy to Files"
          onPress={() => shareBackup(data).then(refresh, (e) => Alert.alert('Couldn’t save a copy', e instanceof Error ? e.message : String(e)))}
        />
        {list.length > 0 && <Button small kind="ghost" title={showAll ? 'Hide backups' : 'Restore…'} onPress={() => setShowAll((v) => !v)} />}
      </Row>
      {showAll &&
        list.map((b) => (
          <Row key={b.date} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: C.text, fontSize: 15 }}>
              {prettyDate(b.date)} <Text style={{ color: C.sub, fontSize: 13 }}>· {Math.max(1, Math.round(b.size / 1024))} KB</Text>
            </Text>
            <Button small kind="ghost" title="Restore" onPress={() => restore(b)} />
          </Row>
        ))}
    </View>
  );
}

