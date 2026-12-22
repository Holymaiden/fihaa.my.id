import { MathUtils } from 'three';

import { ROAR_SECONDS } from '../../audio/dragon-roar';
import type { Perch } from './dragon-flight';
import type { Pose } from './dragon-pose';
import { roaring } from './dragon-pose';
import { isletSpot } from './floating-islet';

// What the dragon does on the floating islet: looks about, strolls along the
// rim, rears up beating its wings, roars, and takes off from there.

export const REST_SECONDS = 16.8;
const STROLL = [3.5, 9.5] as const;
const REAR = 12.8;
// Share of the flying clip once it has reared up.
export const REARED = 0.85;
export const REST_ROAR = 13.8;

// Start and end of the stroll (islet units, clear of its trees and pond).
const FROM = [-4, 12.5] as const;
const TO = [-12.5, 0] as const;

const spot = (share: number) => {
  // Bowed outwards, to follow the rim.
  const bow = Math.sin(share * Math.PI) * 1.8;
  return isletSpot(
    MathUtils.lerp(FROM[0], TO[0], share) - bow * 0.8,
    MathUtils.lerp(FROM[1], TO[1], share) + bow * 0.6,
  );
};

export const TOUCHDOWN: Perch = spot(0);
export const DEPARTURE: Perch = spot(1);

// 0..1..0 over a stretch of time, eased over `fade` seconds at both ends.
export const during = (
  time: number,
  [from, to]: readonly [number, number],
  fade: number,
) =>
  MathUtils.smoothstep(time, from, from + fade) *
  (1 - MathUtils.smoothstep(time, to - fade, to));

const turnTowards = (from: number, to: number, share: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * share;

// A glance to one side, a pause, then to the other.
export const lookAround = (time: number): number =>
  MathUtils.clamp(Math.sin(time * 0.9) * 1.6, -1, 1) * 0.75;

export interface RestMoment {
  perch: Perch;
  walk: number;
  // How much of the flying clip to mix in.
  rear: number;
  pose: Pose;
}

export const restAt = (time: number): RestMoment => {
  const share = MathUtils.smoothstep(time, STROLL[0], STROLL[1]);
  const { position } = spot(share);
  const ahead = spot(Math.min(share + 0.05, 1.05)).position;
  const course = Math.atan2(ahead.x - position.x, ahead.z - position.z);
  const walk = during(time, STROLL, 0.8);
  const rear = MathUtils.smoothstep(time, REAR, REAR + 0.7) * REARED;
  const roar = during(time, [REST_ROAR, REST_ROAR + ROAR_SECONDS], 0.4);

  // Faces out, turns onto its course, and faces out again at the end.
  const yaw = turnTowards(
    turnTowards(
      TOUCHDOWN.yaw,
      course,
      MathUtils.smoothstep(time, STROLL[0] - 0.8, STROLL[0] + 1),
    ),
    DEPARTURE.yaw,
    MathUtils.smoothstep(time, STROLL[1] - 0.8, STROLL[1] + 1),
  );
  // Calm again before it flies off.
  const calm = during(time, [0.5, REST_SECONDS], 1.2);
  return {
    perch: { position, yaw },
    walk,
    rear,
    pose: {
      travel: 0,
      look: lookAround(time) * (1 - walk * 0.8) * (1 - rear) * calm,
      ...roaring(roar, time),
    },
  };
};
