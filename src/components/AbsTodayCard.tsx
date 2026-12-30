import React from 'react';
import { Pressable, Text } from 'react-native';
import { absDue, KIND_LABEL } from '../abs';
import { fmtHM, today } from '../calc';
import { goToTab } from '../nav';
import { useStore } from '../store';
import { C, Card, Sub } from './ui';

/** Today screen: what the abs program wants today and when it locks. Tap to open the Abs tab. */
export function AbsTodayCard({ date }: { date: string }) {
  const { data } = useStore();
  if (date !== today()) return null;
  const due = absDue(data, date);
  if (!due) return null;
  return (
    <Pressable onPress={() => goToTab('abs')}>
      <Card style={due.done ? undefined : { borderWidth: 1, borderColor: C.primary }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>
          🔥 Abs: {KIND_LABEL[due.kind]} {due.done ? '✓' : ''}
        </Text>
        <Sub>{due.done ? 'Done for today.' : `${data.locks.abs ? `Locks at ${fmtHM(due.lockAt)}` : `Due today`} · tap to log it ›`}</Sub>
      </Card>
    </Pressable>
  );
}
