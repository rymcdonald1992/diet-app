// The Forearms program (8 weeks, 3 sessions a week), entered from the plan you pasted. Sessions go in order;
// the phone lock asks for one on Tuesdays, Thursdays and Sundays.
import type { Program, ProgramDay, ProgramExercise } from './types';

const ex = (name: string, detail: string, url?: string): ProgramExercise => ({ name, detail, ...(url ? { url } : {}) });

function day1(week: number): ProgramDay {
  const sets = week >= 3 ? 3 : 2;
  return {
    week,
    day: 1,
    title: 'Strength',
    exercises: [
      ex('Heavy barbell holds', `2 × ${week >= 5 ? 30 : 20} sec hold`, 'https://www.youtube.com/watch?v=EadmSaAGjKk'),
      ex('DB bench-braced wrist curl', `${sets} × 10-12`, 'https://www.youtube.com/watch?v=O5wVOSnyV7M'),
      ex('Standing DB wrist extension', `${sets} × 10-12`, 'https://www.youtube.com/watch?v=qiMQ6bZY3Qo'),
      ex('Reverse grip barbell curl', `${sets} × 10 full + 5 top-half partials`, 'https://www.youtube.com/watch?v=YO98hq3vX7g'),
    ],
  };
}

function day2(week: number): ProgramDay {
  const pinch = ex(
    'Plate pinch',
    `${week >= 5 ? 3 : 2} × max hold, up to 1 min (reps box = seconds held)`,
    'https://www.youtube.com/watch?v=LARw21BBiDk',
  );
  const rest = [
    ex('Behind-the-back DB wrist curl', '2 × 10-12 (barbell version is fine too)', 'https://www.youtube.com/watch?v=vktDyscIDrs'),
    ex('DB bench-braced wrist extension', '2 × 12-15', 'https://www.youtube.com/watch?v=TzZiPfURBqY'),
  ];
  // From week 5 the plate pinch goes first.
  return { week, day: 2, title: 'Hypertrophy', exercises: week >= 5 ? [pinch, ...rest] : [...rest, pinch] };
}

function day3(week: number): ProgramDay {
  return {
    week,
    day: 3,
    title: 'Metabolic',
    exercises: [
      ex('Farmer’s walks', '2 × max strides, 1.5 min rest (reps box = strides)', 'https://www.youtube.com/watch?v=D1r4dzFMIsA'),
      ex('DB bench-braced wrist curl', `${week >= 7 ? 3 : 2} × 15-20`, 'https://www.youtube.com/watch?v=O5wVOSnyV7M'),
      week <= 4
        ? ex('Reverse grip preacher EZ bar curl', '2 × 15-20', 'https://www.youtube.com/watch?v=cezjVm6x3x0')
        : ex('Hammer DB curl', `${week >= 7 ? 3 : 2} × 15-20`, 'https://www.youtube.com/watch?v=zC3nLlEvin4'),
    ],
  };
}

export const FOREARMS_TECHNIQUE_URL = 'https://www.youtube.com/watch?v=MfMxT_jXcPE';

export function forearmsProgram(startedOn: string): Program {
  const days: ProgramDay[] = [];
  for (let w = 1; w <= 8; w++) days.push(day1(w), day2(w), day3(w));
  return {
    name: 'Forearms',
    notes: 'Mostly RPE 8, 30-60 sec rest, thumbless grip. Add reps to the top of the range, then add weight. Holds: add time, then weight.',
    days,
    startedOn,
  };
}
