'use client';

import { useFrame } from '@react-three/fiber';
import { Effect, EffectAttribute } from 'postprocessing';
import { useEffect, useMemo } from 'react';
import type { Camera } from 'three';
import { Matrix4, Uniform, Vector3 } from 'three';

import { ISLAND } from '../../config/island';
import { VISUAL } from '../../config/visual';
import { useEffectsEnabled } from '../../hooks/use-effects-enabled';
import type { WorldPalette } from '../../hooks/use-world-palette';
import { useWorldStore } from '../../store/world-store';
import { weatherMix } from './weather-mix';
import { WIND_GLSL } from './wind';

const { cloudShadows: config } = VISUAL;

// Shadows of passing clouds, sliding over the island with the wind. Every
// pixel's place in the world is worked out from its depth, then followed
// towards the sun to see whether a cloud is in the way; so grass, trees and
// castle darken together without touching their materials.
const fragmentShader = /* glsl */ `
  uniform mat4 uToWorld;
  uniform vec3 uSun;
  uniform float uTime;
  uniform float uAmount;
  ${WIND_GLSL}
  void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
    outputColor = inputColor;
    if (uAmount < 0.01 || depth >= 0.99999) {
      return;
    }
    vec4 place = uToWorld * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
    place.xyz /= place.w;
    // Only the islands themselves, not the hazy range beyond.
    float here = smoothstep(ISLAND_EDGE + 8.0, ISLAND_EDGE, length(place.xz));
    vec2 p = place.xz - uSun.xz / uSun.y * place.y - WIND_DIR * uTime * CLOUD_SPEED;
    float cloud = windNoise(p * CLOUD_SCALE) * 0.68
      + windNoise(p * CLOUD_SCALE * 2.7 + 11.0) * 0.32;
    float shade = smoothstep(0.54, 0.65, cloud) * here * uAmount;
    // Shade is lit by the sky alone: darker, and a little bluer.
    outputColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.9, 1.06), shade) * (1.0 - shade * 0.68);
  }
`;

class CloudShadowsEffect extends Effect {
  constructor() {
    const [x, y, z] = VISUAL.light.sunPosition;
    super('CloudShadowsEffect', fragmentShader, {
      attributes: EffectAttribute.DEPTH,
      defines: new Map([
        ['ISLAND_EDGE', (ISLAND.radius * 1.2).toFixed(1)],
        ['CLOUD_SCALE', config.scale.toFixed(3)],
        ['CLOUD_SPEED', config.speed.toFixed(2)],
      ]),
      uniforms: new Map<string, Uniform>([
        ['uToWorld', new Uniform(new Matrix4())],
        ['uSun', new Uniform(new Vector3(x, y, z).normalize())],
        ['uTime', new Uniform(0)],
        ['uAmount', new Uniform(0)],
      ]),
    });
  }
}

const follow = (
  effect: CloudShadowsEffect,
  camera: Camera,
  { time, amount }: { time: number; amount: number },
) => {
  const { uniforms } = effect;
  (uniforms.get('uToWorld') as Uniform<Matrix4>).value.multiplyMatrices(
    camera.matrixWorld,
    camera.projectionMatrixInverse,
  );
  (uniforms.get('uTime') as Uniform<number>).value = time;
  (uniforms.get('uAmount') as Uniform<number>).value = amount;
};

// For use inside <EffectComposer>.
const CloudShadows = ({ palette }: { palette: WorldPalette }) => {
  const effect = useMemo(() => new CloudShadowsEffect(), []);
  useEffect(() => () => effect.dispose(), [effect]);
  const effects = useEffectsEnabled();
  const strength = palette.isNight ? config.night : config.day;

  useFrame(({ camera, clock }) => {
    // Under full cloud there is no sun to block, and the entrance is drawn
    // in ink.
    const lit = useWorldStore.getState().entered ? 1 - weatherMix.overcast : 0;
    follow(effect, camera, {
      time: effects ? clock.elapsedTime : 0,
      amount: strength * lit,
    });
  });

  return <primitive object={effect} dispose={null} />;
};

export default CloudShadows;
