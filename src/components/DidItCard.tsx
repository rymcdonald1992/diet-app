import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { currentWeightKg, displayToKg, fmtHM, fmtWeight, kgToDisplay, num, today, weightUnit } from '../calc';
import { useStore } from '../store';
import { logWeight, setTaskDone, Task, tasksFor } from '../tasks';
import { Bar, Button, C, Card, Check, Field, H, Row, Sub } from './ui';

/** "Did you do it?" — every task due on the day, with a check. Ticking one stops its alerts for the day. */
export function DidItCard({ date }: { date: string }) {
  const { data, update } = useStore();
  const tasks = tasksFor(data, date);
  if (!tasks.length) return null;
  const doneCount = tasks.filter((t) => t.done).length;
  const all = doneCount === tasks.length;
  const logged = data.weighIns.find((w) => w.date === date);

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H>{all ? '🎉 All done!' : '✅ Did you do it?'}</H>
        <Text style={{ color: all ? C.primary : C.sub, fontWeight: '700' }}>
          {doneCount} / {tasks.length}
        </Text>
      </Row>
      <Bar value={doneCount} max={tasks.length} color={C.primary} />
      <View style={{ marginTop: 8 }}>
        {tasks.map((t) =>
          t.kind === 'weigh' && !t.done ? (
            <WeighRow key={t.key} task={t} date={date} />
          ) : (
            <Pressable
              key={t.key}
              onPress={() => !(t.kind === 'weigh' && logged) && update((d) => setTaskDone(d, date, t.key, !t.done))}
              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9 }}
            >
              <Check on={t.done} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, color: t.done ? C.sub : C.text, textDecorationLine: t.done ? 'line-through' : 'none' }}>
                  {t.emoji} {t.title}
                  {t.kind === 'weigh' && logged ? ` · ${fmtWeight(logged.kg, data.profile.units)}` : ''}
                </Text>
                {t.detail ? (
                  <Text style={{ fontSize: 12, color: C.sub }} numberOfLines={1}>
                    {t.detail}
                  </Text>
                ) : null}
              </View>
              <Text style={{ fontSize: 12, color: C.sub, marginLeft: 8 }}>{fmtHM(t.time)}</Text>
            </Pressable>
          ),
        )}
      </View>
      {date === today() && !all && <Sub style={{ marginTop: 4 }}>Ticking something stops its reminders for today.</Sub>}
    </Card>
  );
}

function WeighRow({ task, date }: { task: Task; date: string }) {
  const { data, update } = useStore();
  const [v, setV] = useState('');
  const units = data.profile.units;
  const save = () => {
    const n = num(v);
    if (n > 0) update((d) => logWeight(d, date, displayToKg(n, units)));
  };
  return (
    <View style={{ paddingVertical: 6 }}>
      <Pressable onPress={() => update((d) => setTaskDone(d, date, 'weigh', true))} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Check on={false} />
        <Text style={{ flex: 1, fontSize: 15, color: C.text }}>
          {task.emoji} {task.title}
        </Text>
        <Text style={{ fontSize: 12, color: C.sub }}>{fmtHM(task.time)}</Text>
      </Pressable>
      <Row style={{ gap: 8, marginTop: 6, marginLeft: 30, alignItems: 'flex-end' }}>
        <Field
          style={{ flex: 1, marginBottom: 0 }}
          label="Weight (optional)"
          value={v}
          onChangeText={setV}
          keyboardType="decimal-pad"
          suffix={weightUnit(units)}
          placeholder={kgToDisplay(currentWeightKg(data), units).toFixed(1)}
          onSubmitEditing={save}
        />
        <Button small title="Log" onPress={save} />
      </Row>
    </View>
  );
}
