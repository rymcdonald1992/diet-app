// The 15 tab's video library: clips you recorded, stored in the app so they play offline (even during a lock).
import fullLeverSitup from './videos/fullLeverSitup';
import windmill from './videos/windmill';

export type LocalVideo = { name: string; match: RegExp; data: string; cues: string[]; aspect?: number };

export const FIFTEEN_VIDEOS: LocalVideo[] = [
  {
    name: 'Full-lever sit-up',
    match: /lever/i,
    data: fullLeverSitup,
    cues: [
      'Lay flat on the floor with knees bent',
      'Squeeze glutes and flatten low back',
      'Keep arms extended through rep',
      'Crunch forward tucking chin',
      'Roll shoulders and chest forward',
      'Keep eyes looking through legs',
      'Bring sternum towards belly button',
    ],
  },
  {
    name: 'Windmill',
    match: /windmill/i,
    data: windmill,
    aspect: 960 / 540,
    cues: [
      'Start in upright supported posture',
      'Keep dumbbell in overhead position',
      'Elbow in line with ear',
      'Stagger stance with one foot back',
      'Hinge hips back while rotating shoulders',
      'Drop other arm down leg towards ankle',
      'Extend hips and drive back up',
      'Spiral body back to starting position',
    ],
  },
];

/** The library clip for an exercise in your 15 program, if there is one. */
export const fifteenVideo = (exercise: string) => FIFTEEN_VIDEOS.find((v) => v.match.test(exercise));
