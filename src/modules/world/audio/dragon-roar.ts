import { noiseBuffer } from './noise';

// The dragon's roar, made live like the rest of the sounds: a low growling
// voice and a rush of breath, overdriven and shaped by a throat that opens
// and closes. The pitch swells up, then falls away to a rumble.

export const ROAR_SECONDS = 2.8;

export interface RoarSound {
  // 0..1, by distance.
  loudness: number;
  // -1 (left) .. 1 (right).
  pan: number;
}

const DRIVE = Float32Array.from({ length: 257 }, (_, index) =>
  Math.tanh((index / 128 - 1) * 3),
);

// [share of the roar, value] points, glided through.
const glide = (
  param: AudioParam,
  start: number,
  [first, ...rest]: [number, number][],
) => {
  param.setValueAtTime(first[1], start);
  for (const [share, value] of rest) {
    param.exponentialRampToValueAtTime(value, start + share * ROAR_SECONDS);
  }
};

export const playRoar = (
  context: AudioContext,
  outputs: AudioNode[],
  { loudness, pan }: RoarSound,
) => {
  const start = context.currentTime;
  const end = start + ROAR_SECONDS;
  const sources: AudioScheduledSourceNode[] = [];

  const drive = context.createWaveShaper();
  drive.curve = DRIVE;

  // The growl: the voice flutters fast, slowing down as it dies away.
  const growl = context.createGain();
  growl.gain.value = 0.55;
  growl.connect(drive);
  const flutter = context.createOscillator();
  flutter.type = 'triangle';
  glide(flutter.frequency, start, [
    [0, 34],
    [0.3, 27],
    [1, 13],
  ]);
  const depth = context.createGain();
  depth.gain.value = 0.4;
  flutter.connect(depth).connect(growl.gain);
  sources.push(flutter);

  for (const [ratio, level] of [
    [1, 0.4],
    [1.013, 0.4],
    [1.498, 0.22],
  ]) {
    const voice = context.createOscillator();
    voice.type = 'sawtooth';
    glide(voice.frequency, start, [
      [0, 58 * ratio],
      [0.18, 112 * ratio],
      [0.5, 94 * ratio],
      [1, 40 * ratio],
    ]);
    const gain = context.createGain();
    gain.gain.value = level;
    voice.connect(gain).connect(growl);
    sources.push(voice);
  }

  const breath = context.createBufferSource();
  breath.buffer = noiseBuffer(context, ROAR_SECONDS);
  const hiss = context.createBiquadFilter();
  hiss.type = 'highpass';
  hiss.frequency.value = 350;
  const hissGain = context.createGain();
  hissGain.gain.value = 2.5;
  breath.connect(hiss).connect(hissGain).connect(growl);
  sources.push(breath);

  // The throat: opens wide, then closes. A second resonance adds the rasp.
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(1, start + ROAR_SECONDS * 0.14);
  envelope.gain.setValueAtTime(1, start + ROAR_SECONDS * 0.5);
  envelope.gain.linearRampToValueAtTime(0, end);
  const throat = context.createBiquadFilter();
  throat.type = 'lowpass';
  throat.Q.value = 3;
  glide(throat.frequency, start, [
    [0, 220],
    [0.2, 1300],
    [0.55, 950],
    [1, 180],
  ]);
  const rasp = context.createBiquadFilter();
  rasp.type = 'bandpass';
  rasp.frequency.value = 1700;
  rasp.Q.value = 1.4;
  const raspGain = context.createGain();
  raspGain.gain.value = 0.35;
  drive.connect(throat).connect(envelope);
  drive.connect(rasp).connect(raspGain).connect(envelope);

  const panner = context.createStereoPanner();
  panner.pan.value = pan;
  const volume = context.createGain();
  volume.gain.value = loudness * 0.4;
  envelope.connect(panner).connect(volume);
  outputs.forEach((output) => volume.connect(output));

  for (const source of sources) {
    source.start(start);
    source.stop(end);
  }
};
