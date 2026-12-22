import type { Group, Object3D } from 'three';
import { MathUtils, Quaternion, Vector3 } from 'three';

// The kit's "Fly" clip is a hover: the back rises at about 53°, and the legs
// and tail hang down. For travelling, the body is tipped forward until the
// back is level, the neck bends up again so it looks where it is going, and
// the tail streams out behind. All on top of the clip, every frame.

const BODY_PITCH = MathUtils.degToRad(48);
const NECK_LIFT = MathUtils.degToRad(34);
const TAIL_LIFT = MathUtils.degToRad(26);
// How much of the clip's tail curl is straightened, and the slow sway that
// replaces it (radians per bone).
const TAIL_STRAIGHT = 0.85;
const TAIL_SWAY = 0.035;
// The point the body tips about (model units above its feet).
const PIVOT = 0.75;

export interface DragonBones {
  neck: Object3D[];
  tail: Object3D[];
  jaw: Object3D | null;
}

export interface Pose {
  // 0 = the clip as it is (hovering, sitting), 1 = travelling.
  travel: number;
  // Radians: head turned to its left, head raised, jaw open.
  look: number;
  lift: number;
  jaw: number;
}

export const RELAXED: Pose = { travel: 0, look: 0, lift: 0, jaw: 0 };

const SHAKE = 0.04;

// Head up, jaws wide and trembling. `amount`: 0..1.
export const roaring = (
  amount: number,
  time: number,
): Pick<Pose, 'lift' | 'jaw'> => ({
  lift: amount * 0.45,
  jaw: amount * (0.42 + Math.sin(time * 30) * SHAKE),
});

export const findBones = (scene: Object3D): DragonBones => {
  const bones: DragonBones = { neck: [], tail: [], jaw: null };
  scene.traverse((object) => {
    if (object.name.startsWith('DEF-neck')) {
      bones.neck.push(object);
    } else if (object.name.startsWith('DEF-tail')) {
      bones.tail.push(object);
    } else if (object.name.startsWith('DEF-Bone002')) {
      bones.jaw = object;
    }
  });
  return bones;
};

const STRAIGHT = new Quaternion();
const axis = new Vector3();
const inParent = new Quaternion();
const turn = new Quaternion();

const SIDEWAYS = 0;
const UPWARDS = 1;

// Turns a bone about one of the dragon's own axes (`body`'s x or y),
// whatever way the bone's axes point. Expects up-to-date world matrices.
const tip = (
  bone: Object3D,
  body: Object3D,
  { angle, about = SIDEWAYS }: { angle: number; about?: number },
) => {
  axis.setFromMatrixColumn(body.matrixWorld, about).normalize();
  bone.parent?.getWorldQuaternion(inParent);
  axis.applyQuaternion(inParent.invert());
  bone.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));
};

export const applyPose = (
  body: Group,
  { neck, tail, jaw }: DragonBones,
  { travel, look, lift, jaw: open, time }: Pose & { time: number },
) => {
  const pitch = BODY_PITCH * travel;
  body.rotation.x = pitch;
  body.position.set(0, PIVOT * (1 - Math.cos(pitch)), -PIVOT * Math.sin(pitch));
  body.updateWorldMatrix(true, true);
  for (const bone of neck) {
    tip(bone, body, { angle: look / neck.length, about: UPWARDS });
    tip(bone, body, { angle: -(NECK_LIFT * travel + lift) / neck.length });
  }
  if (jaw) {
    tip(jaw, body, { angle: open });
  }
  for (const [index, bone] of tail.entries()) {
    if (index === 0) {
      tip(bone, body, { angle: TAIL_LIFT * travel });
      continue;
    }
    bone.quaternion.slerp(STRAIGHT, TAIL_STRAIGHT * travel);
    const sway = Math.sin(time * 1.8 - index * 0.45) * TAIL_SWAY * travel;
    bone.quaternion.multiply(turn.set(0, 0, Math.sin(sway / 2), 1).normalize());
  }
};

// One wing beat of the clip, and the moment in it with the wings spread flat.
const BEAT = 3.2917 / 4;
const SPREAD = 0.62;
const GLIDE_RATE = 0.05;

// Clip speed while cruising: three beats, then the fourth lingers with the
// wings spread, so it glides.
export const beatRate = (clipTime: number, amount: number): number => {
  const beat = Math.floor(clipTime / BEAT) % 4;
  if (beat !== 3) {
    return 1;
  }
  const away = Math.abs((clipTime % BEAT) - SPREAD);
  const glide = 1 - MathUtils.smoothstep(away, 0.02, 0.18);
  return MathUtils.lerp(1, GLIDE_RATE, glide * amount);
};
