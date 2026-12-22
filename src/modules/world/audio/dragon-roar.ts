// The dragon's roar, worked out sample by sample (no recording, nothing to
// license). Layered the way creature voices are built for film: a torrent of
// torn breath, a strained voice that never holds its pitch, a shriek on top
// and a boom underneath, all ringing in a throat that gapes open. Nothing in
// it repeats: a steady beat at these pitches sounds like an engine.

export const ROAR_SECONDS = 4.2;

export interface RoarSound {
  // 0..1, by distance.
  loudness: number;
  // -1 (left) .. 1 (right).
  pan: number;
}

// [seconds, value] points, eased between.
type Line = [time: number, value: number][];

// A snarl, the outburst, a second heave, and a long breath out.
const LOUDNESS: Line = [
  [0, 0],
  [0.28, 0.16],
  [0.42, 0.2],
  [0.56, 1],
  [1.4, 0.9],
  [1.85, 0.6],
  [2.15, 1],
  [2.7, 0.72],
  [3.3, 0.25],
  [ROAR_SECONDS, 0],
];
// How far the jaws are open.
const GAPE: Line = [
  [0, 0.05],
  [0.42, 0.15],
  [0.7, 1],
  [1.4, 0.85],
  [1.85, 0.45],
  [2.2, 1],
  [2.8, 0.45],
  [ROAR_SECONDS, 0],
];
// Pitch of the voice; the shriek sits above it.
const PITCH: Line = [
  [0, 115],
  [0.42, 130],
  [0.65, 235],
  [1.4, 200],
  [1.85, 160],
  [2.15, 245],
  [2.8, 145],
  [ROAR_SECONDS, 105],
];
// How much of the sound is voice rather than bare breath.
const VOICED: Line = [
  [0, 0.25],
  [0.6, 1],
  [1.9, 0.75],
  [2.2, 1],
  [3, 0.4],
  [3.5, 0],
];
// The throat's resonances: pitch with the jaws shut and wide open, share.
const RESONANCES = [
  [170, 430, 1],
  [430, 860, 0.7],
  [1100, 1750, 0.32],
  [2500, 3100, 0.16],
] as const;
// Strained cords, out of tune with each other: pitch, share.
const CORDS = [
  [1, 0.5],
  [1.19, 0.42],
  [0.74, 0.5],
  [1.43, 0.3],
] as const;
const SHRIEK = 3.1;

const along = (line: Line, time: number) => {
  const next = line.findIndex(([at]) => at > time);
  if (next < 1) {
    return line[next === 0 ? 0 : line.length - 1][1];
  }
  const [[from, a], [to, b]] = [line[next - 1], line[next]];
  const share = (time - from) / (to - from);
  return a + (b - a) * share * share * (3 - 2 * share);
};

// There is nothing above 11 kHz in it, so half the usual rate will do; the
// slow lines above only need reading now and then.
const SAMPLE_RATE = 22_050;
const READ_EVERY = 64;

const spread = () => Math.random() * 2 - 1;

// Random wandering round 0 (mostly within -1..1), changing about `speed`
// times a second.
const wanderer = (speed: number, sampleRate: number) => {
  const pace = 1 - Math.exp((-2 * Math.PI * speed) / sampleRate);
  // Keeps the size the same whatever the speed (uniform noise: 1 / √3).
  const size = Math.sqrt((2 - pace) / pace) * 0.9;
  let value = 0;
  return () => {
    value += (spread() - value) * pace;
    return value * size;
  };
};

export const renderRoar = (
  sampleRate = SAMPLE_RATE,
): Float32Array<ArrayBuffer> => {
  const samples = new Float32Array(Math.ceil(sampleRate * ROAR_SECONDS));
  const cords = CORDS.map(([ratio, share]) => ({
    ratio,
    share,
    phase: Math.random(),
    // Jitters faster than the ear can follow, so the note frays into a rasp.
    fray: wanderer(70, sampleRate),
    drift: wanderer(6, sampleRate),
  }));
  const rings = RESONANCES.map(() => ({ low: 0, band: 0 }));
  const tuning = RESONANCES.map(() => 0);
  const tear = wanderer(45, sampleRate);
  const heave = wanderer(7, sampleRate);
  const shriekFray = wanderer(110, sampleRate);
  const boom = wanderer(120, sampleRate);
  let [pitch, gape, loud, voiced] = [0, 0, 0, 0];
  let shriekPhase = 0;
  let softened = 0;
  let floor = 0;
  let peak = 0;

  for (let index = 0; index < samples.length; index++) {
    if (index % READ_EVERY === 0) {
      const time = index / sampleRate;
      pitch = along(PITCH, time);
      gape = along(GAPE, time);
      loud = along(LOUDNESS, time);
      voiced = along(VOICED, time);
      for (const [which, [shut, wide]] of RESONANCES.entries()) {
        const ringing = shut + (wide - shut) * gape;
        tuning[which] = 2 * Math.sin((Math.PI * ringing) / sampleRate);
      }
    }

    let voice = 0;
    for (const cord of cords) {
      const strain = 1 + cord.fray() * 0.22 + cord.drift() * 0.05;
      cord.phase =
        (cord.phase + (pitch * cord.ratio * strain) / sampleRate) % 1;
      voice += (cord.phase * 2 - 1) * cord.share;
    }
    // Breath, rushing out in ragged gusts.
    softened += (spread() - softened) * 0.55;
    const ragged = Math.max(1 + tear() * 0.55 + heave() * 0.2, 0.1);
    const source = (softened * 1.7 + voice * voiced * 0.55) * ragged;

    let sound = 0;
    for (let which = 0; which < rings.length; which++) {
      const ring = rings[which];
      ring.low += tuning[which] * ring.band;
      ring.band += tuning[which] * (source - ring.low - ring.band * 0.3);
      sound += ring.band * RESONANCES[which][2];
    }

    shriekPhase += (pitch * SHRIEK * (1 + shriekFray() * 0.14)) / sampleRate;
    const shriek =
      Math.tanh(Math.sin(shriekPhase * 2 * Math.PI) * 2) *
      gape *
      gape *
      voiced *
      0.3 *
      ragged;

    // Pushed until it tears.
    const torn = Math.tanh(
      (sound * 0.55 + shriek + boom() * 0.75 * ragged) * (0.6 + loud * 1.1),
    );
    // Without the inaudible lowest part, which would only eat up loudness.
    floor += (torn - floor) * 0.008;
    samples[index] = (torn - floor) * loud;
    peak = Math.max(peak, Math.abs(samples[index]));
  }
  return samples.map((value) => (value / peak) * 0.95);
};

export const roarBuffer = (context: AudioContext) => {
  const samples = renderRoar();
  const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
  buffer.copyToChannel(samples, 0);
  return buffer;
};

export const playRoar = (
  buffer: AudioBuffer,
  outputs: AudioNode[],
  { loudness, pan }: RoarSound,
) => {
  const { context } = outputs[0];
  const source = context.createBufferSource();
  source.buffer = buffer;
  // Never quite the same twice.
  source.playbackRate.value = 0.95 + Math.random() * 0.1;
  const panner = context.createStereoPanner();
  panner.pan.value = pan;
  const volume = context.createGain();
  // It carries: distance takes some of it away, never the most.
  volume.gain.value = 0.35 + loudness * 0.4;
  source.connect(panner).connect(volume);
  outputs.forEach((output) => volume.connect(output));
  source.start();
};
