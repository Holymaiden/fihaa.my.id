'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type {
  AnimationAction,
  AnimationClip,
  Camera,
  Group,
  Mesh,
  Object3D,
} from 'three';
import { AnimationMixer, MathUtils, Vector3 } from 'three';

import { useKit } from '../../assets/use-kit';
import type { RoarSound } from '../../audio/dragon-roar';
import { ROAR_SECONDS } from '../../audio/dragon-roar';
import { useEffectsEnabled } from '../../hooks/use-effects-enabled';
import { useWorldStore } from '../../store/world-store';
import type { Flight, Perch } from './dragon-flight';
import { buildFlights, cruise, LAIR } from './dragon-flight';
import type { Pose } from './dragon-pose';
import {
  applyPose,
  beatRate,
  findBones,
  RELAXED,
  roaring,
} from './dragon-pose';
import {
  DEPARTURE,
  during,
  lookAround,
  REARED,
  REST_ROAR,
  REST_SECONDS,
  restAt,
  TOUCHDOWN,
} from './dragon-rest';

// The guardian of the hidden vault (CC BY 4.0, see ASSETS.md). It sits by
// the treasure, now and then flies round the island, visits the floating
// islet and comes home. It stays put while a place is open, so it never
// draws attention from what the visitor is reading.

const SCALE = 2;
// Seconds. It takes off at the earliest LINGER after the visitor enters or
// closes a place.
const LINGER = 10;
const WATCH = 45;
// Blending between sitting and flying, and turning to face the right way.
const LIFT_SECONDS = 0.9;
const TURN_SECONDS = 2.6;
// It comes in facing its perch, and turns about slowly while hovering.
const LANDING_TURN_SECONDS = 3.8;
const RAMP_SECONDS = 4;
const SHADOW_EVERY = 6;

// When it roars, seconds into a stage: as it rises into view from under
// the island, and just before it leaves the islet.
const ROARS: Partial<Record<Stage, number>> = { out: 4, rest: REST_ROAR };
// Heard at full strength from this near, and never fainter than FAINTEST.
const LOUD_WITHIN = 14;
const FAINTEST = 0.4;

const CLIPS = ['Idle Sit', 'Fly', 'Idle Stand', 'Walk'] as const;
type Clip = (typeof CLIPS)[number];

type Stage = 'watch' | 'out' | 'rest' | 'back';
const NEXT: Record<Stage, Stage> = {
  watch: 'out',
  out: 'rest',
  rest: 'back',
  back: 'watch',
};

const FLIGHTS = buildFlights(TOUCHDOWN, DEPARTURE);

const UP = new Vector3(0, 1, 0);
const heading = new Vector3();
const later = new Vector3();

const settle = (group: Group, perch: Perch) => {
  group.position.copy(perch.position);
  group.quaternion.setFromAxisAngle(UP, perch.yaw);
};

const eachMesh = (scene: Object3D, change: (mesh: Mesh) => void) =>
  scene.traverse((object) => {
    if ((object as Mesh).isMesh) {
      change(object as Mesh);
    }
  });

const castShadows = (scene: Object3D, on: boolean) =>
  eachMesh(scene, (mesh) => {
    mesh.castShadow = on;
  });

const prepare = (scene: Object3D) =>
  eachMesh(scene, (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Its bounds are those of the bind pose, not of the open wings.
    mesh.frustumCulled = false;
    mesh.raycast = () => null;
  });

const ramp = (seconds: number, length: number) =>
  MathUtils.smoothstep(seconds, 0, length);

interface Leg {
  flight: Flight;
  from: Perch;
  to: Perch;
}

// Places the dragon along a flight: nose along the path, leaning into the
// turns, and swinging round to its perch's direction at either end.
const fly = (group: Group, { flight, from, to }: Leg, seconds: number) => {
  const { curve, seconds: total } = flight;
  const rampShare = RAMP_SECONDS / total;
  const share = cruise(Math.min(seconds / total, 1), rampShare);
  curve.getPointAt(share, group.position);
  curve.getTangentAt(share, heading);
  curve.getTangentAt(Math.min(share + 0.02, 1), later);
  const lean = MathUtils.clamp(heading.cross(later).y * -2.5, -0.4, 0.4);

  curve.getTangentAt(share, heading);
  // It climbs and dives with a flatter back than the path itself.
  const pitch = -Math.asin(heading.y) * 0.6;
  const start = seconds < total / 2;
  const settled = start
    ? ramp(seconds, TURN_SECONDS)
    : ramp(total - seconds, LANDING_TURN_SECONDS);
  // How far the perch faces from the path's end. Worked out there, not from
  // where it is now: near half a turn, the shorter way round could change
  // sides midway and make it jump.
  curve.getTangentAt(start ? 0 : 1, later);
  const away = (start ? from : to).yaw - Math.atan2(later.x, later.z);
  const about = Math.atan2(Math.sin(away), Math.cos(away));
  group.rotation.set(
    pitch * settled,
    Math.atan2(heading.x, heading.z) + about * (1 - settled),
    lean * settled,
    'YXZ',
  );
};

// How loud the roar is from where the camera stands, and from which side.
const heardFrom = (group: Group, camera: Camera): RoarSound => {
  const spot = camera.worldToLocal(group.getWorldPosition(new Vector3()));
  const distance = Math.max(spot.length(), 1);
  return {
    loudness: MathUtils.clamp(LOUD_WITHIN / distance, FAINTEST, 1),
    pan: (spot.x / distance) * 0.8,
  };
};

const useClips = (scene: Object3D, animations: AnimationClip[]) =>
  useMemo(() => {
    const created = new AnimationMixer(scene);
    const byName = {} as Record<Clip, AnimationAction>;
    for (const name of CLIPS) {
      const clip = animations.find((item) => item.name === name);
      if (!clip) {
        throw new Error(`Animation "${name}" is missing from the dragon.`);
      }
      byName[name] = created.clipAction(clip).play();
    }
    return { mixer: created, actions: byName };
  }, [scene, animations]);

const Dragon = () => {
  const { scene, animations } = useKit('dragon');
  const effects = useEffectsEnabled();
  const get = useThree((state) => state.get);
  const invalidate = useThree((state) => state.invalidate);
  const groupRef = useRef<Group>(null);
  const bodyRef = useRef<Group>(null);
  const bones = useMemo(() => findBones(scene), [scene]);
  const stage = useRef<Stage>('watch');
  const frame = useRef(0);
  // Late in its watch, so visitors soon get to see it fly.
  const seconds = useRef(WATCH - LINGER);

  const { mixer, actions } = useClips(scene, animations);

  // The shadow map is only redrawn on demand (see shadow-updater.tsx), so
  // the dragon casts one while it sits and none while it flies.
  const setGrounded = (grounded: boolean) => {
    castShadows(scene, grounded);
    get().gl.shadowMap.needsUpdate = true;
  };

  useEffect(() => prepare(scene), [scene]);

  const pose = (
    weights: Partial<Record<Clip, number>>,
    { delta, ...shape }: { delta: number } & Partial<Pose>,
  ) => {
    for (const name of CLIPS) {
      actions[name].setEffectiveWeight(weights[name] ?? 0);
    }
    mixer.update(delta);
    if (bodyRef.current) {
      applyPose(bodyRef.current, bones, {
        ...RELAXED,
        ...shape,
        time: mixer.time,
      });
    }
  };

  // Effects off: it just sits there.
  useEffect(() => {
    if (!effects && groupRef.current) {
      stage.current = 'watch';
      seconds.current = 0;
      settle(groupRef.current, LAIR);
      setGrounded(true);
      pose({ 'Idle Sit': 1 }, { delta: 0 });
      invalidate();
    }
  });

  useFrame(({ gl, camera }, frameDelta) => {
    const group = groupRef.current;
    if (!group || !effects) {
      return;
    }
    // A hidden tab must not skip half a flight.
    const delta = Math.min(frameDelta, 0.1);
    seconds.current += delta;

    const { entered, activeStation } = useWorldStore.getState();
    const lengths: Record<Stage, number> = {
      watch: WATCH,
      out: FLIGHTS.out.seconds,
      rest: REST_SECONDS,
      back: FLIGHTS.back.seconds,
    };
    if (stage.current === 'watch' && (!entered || activeStation)) {
      seconds.current = Math.min(seconds.current, WATCH - LINGER);
    }
    if (seconds.current >= lengths[stage.current]) {
      stage.current = NEXT[stage.current];
      seconds.current = 0;
      setGrounded(stage.current === 'watch' || stage.current === 'rest');
    }

    const now = stage.current;
    const time = seconds.current;
    const roarAt = ROARS[now] ?? Infinity;
    if (time >= roarAt && time - delta < roarAt) {
      useWorldStore.getState().setRoar(heardFrom(group, camera));
    }
    if (now === 'watch') {
      settle(group, LAIR);
      // Keeps an eye on both sides of its treasure.
      pose(
        { 'Idle Sit': 1 },
        {
          delta,
          look: lookAround(time * 0.5) * ramp(Math.min(time, WATCH - time), 2),
        },
      );
      return;
    }
    if (now === 'rest') {
      const { perch, walk, rear, pose: shape } = restAt(time);
      settle(group, perch);
      actions.Fly.setEffectiveTimeScale(1.2);
      actions.Walk.setEffectiveTimeScale(0.6);
      pose(
        { Walk: walk, Fly: rear, 'Idle Stand': 1 - walk - rear },
        { delta, ...shape },
      );
      // Its shadow follows, at a fraction of the cost of every frame.
      if (walk + rear > 0 && frame.current++ % SHADOW_EVERY === 0) {
        gl.shadowMap.needsUpdate = true;
      }
      return;
    }
    const out = now === 'out';
    const flight = out ? FLIGHTS.out : FLIGHTS.back;
    fly(
      group,
      { flight, from: out ? LAIR : DEPARTURE, to: out ? TOUCHDOWN : LAIR },
      time,
    );
    const left = flight.seconds - time;
    // It leaves the islet already reared up, wings beating.
    const flying = Math.min(
      MathUtils.lerp(out ? 0 : REARED, 1, ramp(time, LIFT_SECONDS)),
      ramp(left, LIFT_SECONDS),
    );
    // Sits in the lair, stands on the islet.
    const idle: Clip = out === time < left ? 'Idle Sit' : 'Idle Stand';
    // Beats harder taking off and landing than when cruising.
    const travel = ramp(Math.min(time, left), RAMP_SECONDS);
    actions.Fly.setEffectiveTimeScale(
      MathUtils.lerp(1.7, 1.05, travel) * beatRate(actions.Fly.time, travel),
    );
    const roar = during(time, [roarAt, roarAt + ROAR_SECONDS], 0.4);
    pose(
      { Fly: flying, [idle]: 1 - flying },
      { delta, travel, ...roaring(roar, time) },
    );
  });

  return (
    <group ref={groupRef} scale={SCALE}>
      <group ref={bodyRef}>
        <primitive object={scene} dispose={null} />
      </group>
    </group>
  );
};

export default Dragon;
