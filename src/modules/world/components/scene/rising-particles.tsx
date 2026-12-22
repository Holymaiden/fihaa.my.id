'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  NormalBlending,
  ShaderMaterial,
  Vector2,
} from 'three';

import { useEffectsEnabled } from '../../hooks/use-effects-enabled';
import { fogUniforms, setUniforms, setVector } from './shader-utils';
import { WIND_GLSL } from './wind';

// Things that rise from a spot and are carried off by the wind: chimney
// smoke, campfire sparks, embers over the meadow. Each particle lives for
// about `seconds`, over and over; all motion is in the shader.
interface RisingParticlesProps {
  // Where each particle starts (x, y, z each), in the parent's frame.
  origins: number[];
  seconds: number;
  // How far it climbs, and how far the wind has carried it by the end.
  rise: number;
  blow: number;
  // Diameter when new and when old (world units).
  size: readonly [number, number];
  // How far it wavers from side to side.
  waver: number;
  color: string;
  opacity: number;
  // Glowing specks add light (above 1 they bloom); smoke covers instead.
  glow?: number;
}

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uSeconds;
  uniform float uRise;
  uniform float uBlow;
  uniform float uWaver;
  uniform vec2 uSize;
  uniform float uPixels;
  attribute float aSeed;
  varying float vAge;
  varying float vSeed;
  ${WIND_GLSL}
  #include <fog_pars_vertex>
  void main() {
    float pace = 0.75 + 0.5 * fract(aSeed * 7.3);
    float age = fract(uTime * pace / uSeconds + aSeed);
    vAge = age;
    vSeed = aSeed;
    vec3 p = position;
    // Fast at first, slowing as it cools.
    p.y += uRise * pace * (1.0 - (1.0 - age) * (1.0 - age));
    p.xz += WIND_DIR * uBlow * age * age;
    float turn = age * 9.0 + aSeed * 40.0;
    p.xz += vec2(sin(turn), cos(turn * 0.8)) * uWaver * age;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = mix(uSize.x, uSize.y, age)
      * projectionMatrix[1][1] * uPixels / -mvPosition.z;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uGlow;
  varying float vAge;
  varying float vSeed;
  ${WIND_GLSL}
  #include <fog_pars_fragment>
  void main() {
    vec2 at = gl_PointCoord - 0.5;
    float soft = smoothstep(0.5, 0.0, length(at));
    float life = smoothstep(0.0, 0.12, vAge) * smoothstep(1.0, 0.45, vAge);
    #ifdef GLOWING
      float flicker = 0.7 + 0.3 * sin(vAge * 60.0 + vSeed * 50.0);
      gl_FragColor = vec4(uColor * uGlow * flicker, soft * life * uOpacity);
    #else
      // Billows: lumps in the outline, lit from above.
      float lumps = windNoise(at * 6.0 + vSeed * 40.0 + vAge * 2.0);
      float puff = smoothstep(0.15, 0.6, soft * (0.55 + lumps * 0.9));
      gl_FragColor = vec4(
        uColor * (0.82 - at.y * 0.35),
        puff * life * uOpacity
      );
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const RisingParticles = ({
  origins,
  seconds,
  rise,
  blow,
  size,
  waver,
  color,
  opacity,
  glow = 0,
}: RisingParticlesProps) => {
  const effects = useEffectsEnabled();
  const geometry = useMemo(() => {
    const built = new BufferGeometry();
    built.setAttribute('position', new Float32BufferAttribute(origins, 3));
    // Golden-ratio steps spread the births evenly over a lifetime.
    const seeds = Array.from(
      { length: origins.length / 3 },
      (_, index) => (index * 0.618_034) % 1,
    );
    built.setAttribute('aSeed', new Float32BufferAttribute(seeds, 1));
    return built;
  }, [origins]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const glowing = glow > 0;
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        defines: glowing ? { GLOWING: '' } : {},
        transparent: true,
        depthWrite: false,
        blending: glowing ? AdditiveBlending : NormalBlending,
        fog: !glowing,
        uniforms: {
          ...fogUniforms(),
          uTime: { value: 0 },
          uSeconds: { value: 1 },
          uRise: { value: 0 },
          uBlow: { value: 0 },
          uWaver: { value: 0 },
          uSize: { value: new Vector2() },
          uPixels: { value: 1 },
          uColor: { value: new Color() },
          uOpacity: { value: 1 },
          uGlow: { value: 1 },
        },
      }),
    [glowing],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    setUniforms(material, {
      uSeconds: seconds,
      uRise: rise,
      uBlow: blow,
      uWaver: waver,
      uColor: color,
      uOpacity: opacity,
      uGlow: glow,
    });
    setVector(material, 'uSize', [...size]);
  }, [material, seconds, rise, blow, waver, color, opacity, glow, size]);

  useFrame(({ clock, gl }) => {
    setUniforms(material, {
      uTime: clock.elapsedTime,
      uPixels: gl.domElement.height / 2,
    });
  });

  // Nothing rises in a still scene.
  return effects ? (
    <points geometry={geometry} material={material} frustumCulled={false} />
  ) : null;
};

export default RisingParticles;
