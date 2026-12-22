// What the camera hears right now: how near each source is (level 0..1)
// and on which side (pan -1..1). Written every frame by the scene
// (sound-probe.tsx), read a few times a second by the engine.
export interface HeardSource {
  level: number;
  pan: number;
}

export const soundscape = {
  falls: { level: 0, pan: 0 },
  stream: { level: 0, pan: 0 },
  fire: { level: 0, pan: 0 },
  // Strength of the wind that bends the grass, around 1.
  gust: 1,
};
