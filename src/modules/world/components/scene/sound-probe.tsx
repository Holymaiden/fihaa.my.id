'use client';

import { useFrame } from '@react-three/fiber';
import type { Camera } from 'three';
import { Vector3 } from 'three';

import type { HeardSource } from '../../audio/soundscape';
import { soundscape } from '../../audio/soundscape';
import {
  STATION_ANGLES,
  stationAnchor,
  STREAM_PATH,
  streamLevel,
} from '../../config/island';
import { CAMPFIRE_SPOT } from '../../config/props';
import { toIsland } from './island-frame';
import { islandTurn } from './island-turn';
import { waterfallSources } from './rain-lens';
import { weatherMix } from './weather-mix';

// Distance (world units) at which each source has dropped to half.
const REACH = { falls: 8, stream: 3.5, fire: 3.2 };

const UP = new Vector3(0, 1, 0);
const spot = new Vector3();
const nearest = new Vector3();

const FIRE = new Vector3(
  ...toIsland(
    { model: 'campfire', position: CAMPFIRE_SPOT },
    stationAnchor('experience'),
    STATION_ANGLES.experience,
  ).position,
);
const STREAM_SPOTS = STREAM_PATH.map(
  ([x, z], index) =>
    new Vector3(x, streamLevel(index / (STREAM_PATH.length - 1)), z),
);

// Writes how a source at `point` (world frame) sounds from the camera.
const hear = (
  source: HeardSource,
  camera: Camera,
  { point, reach }: { point: Vector3; reach: number },
) => {
  const distance = point.distanceTo(camera.position);
  source.level = 1 / (1 + (distance / reach) ** 2);
  const local = camera.worldToLocal(point);
  // Right beside it, it is all around.
  source.pan = (local.x / Math.max(distance, 1.5)) * 0.8;
};

const nearestOf = (points: Vector3[], from: Vector3) =>
  points.reduce((best, point) =>
    point.distanceToSquared(from) < best.distanceToSquared(from) ? point : best,
  );

// The visitor's ears: works out how near the camera is to the waterfalls,
// the stream and the campfire, for the sound engine.
const SoundProbe = () => {
  useFrame(({ camera }) => {
    let closest = Infinity;
    for (const { top, drop } of waterfallSources) {
      top.getWorldPosition(spot);
      spot.y = Math.min(Math.max(camera.position.y, spot.y - drop), spot.y);
      const distance = spot.distanceTo(camera.position);
      if (distance < closest) {
        closest = distance;
        nearest.copy(spot);
      }
    }
    if (closest < Infinity) {
      hear(soundscape.falls, camera, { point: nearest, reach: REACH.falls });
    }

    // The island turns: look for the nearest water in its own frame.
    spot.copy(camera.position).applyAxisAngle(UP, -islandTurn.angle);
    nearest
      .copy(nearestOf(STREAM_SPOTS, spot))
      .applyAxisAngle(UP, islandTurn.angle);
    hear(soundscape.stream, camera, { point: nearest, reach: REACH.stream });

    nearest.copy(FIRE).applyAxisAngle(UP, islandTurn.angle);
    hear(soundscape.fire, camera, { point: nearest, reach: REACH.fire });

    soundscape.gust = weatherMix.gust;
  });
  return null;
};

export default SoundProbe;
