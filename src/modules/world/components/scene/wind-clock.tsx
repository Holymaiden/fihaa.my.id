'use client';

import { useFrame } from '@react-three/fiber';

import { useEffectsEnabled } from '../../hooks/use-effects-enabled';
import { windUniforms } from './foliage-sway';
import { weatherMix } from './weather-mix';

// 0.55..1.45, never quite repeating.
const gustAt = (time: number) =>
  1 +
  Math.sin(time * 0.23) * Math.sin(time * 0.37 + 1) * 0.33 +
  Math.sin(time * 0.91) * 0.12;

// Drives the wind shared by the patched trees, bushes and flowers (gusts
// pick up in the rain; still when effects are off).
const WindClock = () => {
  const effects = useEffectsEnabled();
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    weatherMix.gust = gustAt(time);
    windUniforms.uTime.value = effects ? time : 0;
    windUniforms.uWind.value = effects
      ? (1 + weatherMix.rain * 1.2) * weatherMix.gust
      : 0;
  });
  return null;
};

export default WindClock;
