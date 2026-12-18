import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { displayToKg, KG_PER_LB, kgToDisplay, num, weightUnit } from '../calc';
import { ACTIVITY, Activity, Profile, Sex, Units } from '../types';
import { Button, C, Field, Row, Segmented, Sub } from './ui';


export function ProfileForm({
  profile,
  onSave,
  saveLabel = 'Save',
}: {
  profile: Profile;
  onSave: (p: Profile) => void;
  saveLabel?: string;
}) {
  const [units, setUnits] = useState<Units>(profile.units);
  const [sex, setSex] = useState<Sex>(profile.sex);
  const [age, setAge] = useState(String(profile.age));
  const totalIn = profile.heightCm / 2.54;
  const [ft, setFt] = useState(String(Math.floor(totalIn / 12)));
  const [inch, setInch] = useState(String(Math.round(totalIn % 12)));
  const [cm, setCm] = useState(String(Math.round(profile.heightCm)));
  const [weight, setWeight] = useState(kgToDisplay(profile.startWeightKg, profile.units).toFixed(0));
  const [goal, setGoal] = useState(kgToDisplay(profile.goalWeightKg, profile.units).toFixed(0));
  const [activity, setActivity] = useState<Activity>(profile.activity);
  const [rate, setRate] = useState(profile.weeklyLossKg);

  const switchUnits = (u: Units) => {
    if (u === units) return;
    const conv = (s: string) => kgToDisplay(displayToKg(num(s), units), u).toFixed(0);
    setWeight(conv(weight));
    setGoal(conv(goal));
    setUnits(u);
  };

  const rates = units === 'imperial' ? [0, 0.5, 1, 1.5, 2].map((lb) => lb * KG_PER_LB) : [0, 0.25, 0.5, 0.75, 1];
  const nearest = rates.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a));
  const rateLabel = (kg: number) =>
    kg === 0 ? 'Maintain' : units === 'imperial' ? `${+(kg / KG_PER_LB).toFixed(1)} lb` : `${kg} kg`;

  const save = () => {
    const heightCm = units === 'imperial' ? (num(ft) * 12 + num(inch)) * 2.54 : num(cm);
    onSave({
      ...profile,
      units,
      sex,
      age: Math.round(num(age)) || profile.age,
      heightCm: heightCm || profile.heightCm,
      startWeightKg: displayToKg(num(weight), units) || profile.startWeightKg,
      goalWeightKg: displayToKg(num(goal), units) || profile.goalWeightKg,
      activity,
      weeklyLossKg: nearest,
    });
  };

  return (
    <View>
      <Label>Units</Label>
      <Segmented options={[{ value: 'imperial', label: 'lb / ft / oz' }, { value: 'metric', label: 'kg / cm / ml' }]} value={units} onChange={switchUnits} />
      <Label>Sex (for the calorie formula)</Label>
      <Segmented options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} value={sex} onChange={setSex} />
      <View style={{ height: 12 }} />
      <Row style={{ gap: 8 }}>
        <Field style={{ flex: 1 }} label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" />
        {units === 'imperial' ? (
          <>
            <Field style={{ flex: 1 }} label="Height" value={ft} onChangeText={setFt} keyboardType="number-pad" suffix="ft" />
            <Field style={{ flex: 1 }} label=" " value={inch} onChangeText={setInch} keyboardType="number-pad" suffix="in" />
          </>
        ) : (
          <Field style={{ flex: 2 }} label="Height" value={cm} onChangeText={setCm} keyboardType="number-pad" suffix="cm" />
        )}
      </Row>
      <Row style={{ gap: 8 }}>
        <Field style={{ flex: 1 }} label="Current weight" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" suffix={weightUnit(units)} />
        <Field style={{ flex: 1 }} label="Goal weight" value={goal} onChangeText={setGoal} keyboardType="decimal-pad" suffix={weightUnit(units)} />
      </Row>
      <Label>Activity</Label>
      <View style={{ gap: 6 }}>
        {ACTIVITY.map((a) => (
          <Segmented key={a.key} options={[{ value: a.key, label: a.label }]} value={activity === a.key ? a.key : ('' as Activity)} onChange={setActivity} />
        ))}
      </View>
      <Label>Weekly weight-loss pace</Label>
      <Segmented options={rates.map((r) => ({ value: r, label: rateLabel(r) }))} value={nearest} onChange={setRate} />
      {nearest >= 0.9 && <Sub style={{ marginTop: 6 }}>Aggressive — fine for short stretches, harder to stick with.</Sub>}
      <Button title={saveLabel} onPress={save} style={{ marginTop: 16 }} />
    </View>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <Text style={{ fontSize: 13, color: C.sub, marginTop: 12, marginBottom: 6 }}>{children}</Text>;
}
