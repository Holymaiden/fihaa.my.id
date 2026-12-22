// Folk music and nature sounds, made live with the Web Audio API (no files
// to download, nothing to license). Waterfalls, the stream and the campfire
// grow louder as the camera nears them; wind, rain, birds or crickets sit
// underneath. No three.js and no React here.

import type { RoarSound } from './dragon-roar';
import { playRoar, roarBuffer } from './dragon-roar';
import { FolkMusic, STEP_SECONDS } from './folk-music';
import { noiseBuffer } from './noise';
import type { HeardSource } from './soundscape';
import { soundscape } from './soundscape';

export interface AmbientMood {
  night: boolean;
  rain: number;
  mist: number;
}

const LOOKAHEAD = 1.2;
const TICK_SECONDS = 0.25;

interface NoiseLoop {
  gain: GainNode;
  pan: StereoPannerNode;
}

// Loudness of each source right beside it.
const LEVELS = { fallsRumble: 0.42, fallsHiss: 1.1, stream: 0.7, fire: 0.3 };

// A long, dark hall built from decaying noise.
const reverbImpulse = (context: AudioContext) => {
  const seconds = 4.5;
  const length = context.sampleRate * seconds;
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let index = 0; index < length; index++) {
      data[index] = (Math.random() * 2 - 1) * (1 - index / length) ** 3;
    }
  }
  return impulse;
};

export class AmbientEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private song: FolkMusic | null = null;
  private wind: NoiseLoop | null = null;
  private rain: NoiseLoop | null = null;
  private falls: { rumble: NoiseLoop; hiss: NoiseLoop } | null = null;
  private stream: NoiseLoop | null = null;
  private fire: NoiseLoop | null = null;
  private roarSound: AudioBuffer | null = null;
  private timer = 0;
  private nextStep = 0;
  private step = 0;
  private mood: AmbientMood = { night: false, rain: 0, mist: 0 };

  // Must be called from a click or key press (browsers block audio
  // until the visitor does something).
  start() {
    if (this.context) {
      void this.context.resume();
      this.fade(1);
      return;
    }
    const context = new AudioContext();
    this.context = context;
    const master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    this.master = master;

    const reverb = context.createConvolver();
    reverb.buffer = reverbImpulse(context);
    const wet = context.createGain();
    wet.gain.value = 0.55;
    reverb.connect(wet).connect(master);
    this.reverb = reverb;

    const music = context.createGain();
    music.gain.value = 0.5;
    music.connect(master);
    music.connect(reverb);
    this.music = music;
    this.song = new FolkMusic(context, music);
    this.roarSound = roarBuffer(context);

    this.wind = this.loopNoise({
      type: 'bandpass',
      frequency: 420,
      q: 0.7,
    });
    this.rain = this.loopNoise({
      type: 'highpass',
      frequency: 900,
      q: 0.3,
    });
    this.falls = {
      rumble: this.loopNoise({ type: 'lowpass', frequency: 520, q: 0.4 }),
      hiss: this.loopNoise({ type: 'highpass', frequency: 1500, q: 0.3 }),
    };
    this.stream = this.loopNoise({
      type: 'bandpass',
      frequency: 1050,
      q: 1.1,
    });
    this.fire = this.loopNoise({ type: 'lowpass', frequency: 210, q: 0.5 });
    this.applyMood();

    this.nextStep = context.currentTime + 0.3;
    this.timer = window.setInterval(() => {
      this.hearSurroundings();
      this.schedule();
    }, TICK_SECONDS * 1000);
    this.fade(1);
  }

  stop() {
    this.fade(0);
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.context?.close();
    this.context = null;
  }

  get running() {
    return this.context?.state === 'running';
  }

  // Rushing air for a camera move: falling in pitch when diving onto the
  // island, rising when flying back out. A run on the lute on top.
  whoosh(kind: 'enter' | 'exit' | 'intro') {
    const context = this.context;
    if (!context || context.state !== 'running' || !this.master) {
      return;
    }
    const now = context.currentTime;
    const length = kind === 'intro' ? 4 : 2.8;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(context, length);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    const [high, low] = [1900, 260];
    filter.frequency.setValueAtTime(kind === 'exit' ? low : high, now);
    filter.frequency.exponentialRampToValueAtTime(
      kind === 'exit' ? high : low,
      now + length * 0.9,
    );
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(
      kind === 'intro' ? 0.16 : 0.22,
      now + length * 0.45,
    );
    gain.gain.linearRampToValueAtTime(0, now + length);
    source.connect(filter).connect(gain);
    gain.connect(this.master);
    if (this.reverb) {
      gain.connect(this.reverb);
    }
    source.start(now);
    source.stop(now + length);
    // Landing (or arriving): a rising arpeggio as the move settles.
    const notes = kind === 'exit' ? [86, 81, 77, 74] : [74, 77, 81, 86, 89];
    notes.forEach((note, index) =>
      this.song?.pluck(note, now + length * 0.55 + index * 0.11, 0.14),
    );
  }

  // A rising sparkle, for finding a crystal.
  chime() {
    const context = this.context;
    if (!context || context.state !== 'running') {
      return;
    }
    const now = context.currentTime;
    [81, 86, 89, 93].forEach((note, index) =>
      this.song?.pluck(note, now + index * 0.09, 0.16),
    );
  }

  roar(sound: RoarSound) {
    const { context, master, reverb, roarSound } = this;
    if (context?.state === 'running' && master && reverb && roarSound) {
      playRoar(roarSound, [master, reverb], sound);
    }
  }

  setMood(mood: AmbientMood) {
    this.mood = mood;
    this.applyMood();
  }

  private fade(to: number) {
    const { context, master } = this;
    if (!context || !master) {
      return;
    }
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(to * 0.8, context.currentTime, 0.8);
  }

  private applyMood() {
    const { context, rain: rainLoop, music } = this;
    if (!context || !rainLoop || !music) {
      return;
    }
    const now = context.currentTime;
    const { rain, night } = this.mood;
    rainLoop.gain.gain.setTargetAtTime(rain * 0.16, now, 2);
    // Quieter, softer music at night and in the rain.
    music.gain.setTargetAtTime((night ? 0.38 : 0.5) * (1 - rain * 0.3), now, 2);
  }

  // Follows the camera: nearer sources are louder, and come from their own
  // side. The wind swells with the gusts that bend the grass.
  private hearSurroundings() {
    const { context, wind, falls, stream, fire } = this;
    if (!context || !wind || !falls || !stream || !fire) {
      return;
    }
    const now = context.currentTime;
    const set = (
      loop: NoiseLoop,
      { level, pan }: HeardSource,
      loud: number,
    ) => {
      loop.gain.gain.setTargetAtTime(level * loud, now, 0.3);
      loop.pan.pan.setTargetAtTime(pan, now, 0.3);
    };
    set(falls.rumble, soundscape.falls, LEVELS.fallsRumble);
    // The hiss carries less far than the rumble.
    set(
      falls.hiss,
      soundscape.falls,
      LEVELS.fallsHiss * soundscape.falls.level,
    );
    set(stream, soundscape.stream, LEVELS.stream);
    set(fire, soundscape.fire, LEVELS.fire);
    const { rain, mist } = this.mood;
    wind.gain.gain.setTargetAtTime(
      (0.05 + rain * 0.08 + mist * 0.03) * soundscape.gust ** 2,
      now,
      0.6,
    );

    const { stream: water, fire: flames } = soundscape;
    if (Math.random() < water.level * 0.9) {
      this.plip(now + Math.random() * TICK_SECONDS, water);
    }
    for (let count = 0; count < 4; count++) {
      if (Math.random() < flames.level * 0.5) {
        this.crackle(now + Math.random() * TICK_SECONDS, flames);
      }
    }
  }

  private loopNoise({
    type,
    frequency,
    q,
  }: {
    type: BiquadFilterType;
    frequency: number;
    q: number;
  }): NoiseLoop {
    const context = this.context as AudioContext;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(context, 6);
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    // Slow swell, like gusts.
    const lfo = context.createOscillator();
    lfo.frequency.value = 0.07 + Math.random() * 0.05;
    const depth = context.createGain();
    depth.gain.value = frequency * 0.35;
    lfo.connect(depth).connect(filter.frequency);
    const gain = context.createGain();
    gain.gain.value = 0;
    const pan = context.createStereoPanner();
    source
      .connect(filter)
      .connect(gain)
      .connect(pan)
      .connect(this.master as GainNode);
    // Loops share a length; start apart so they never beat together.
    source.start(0, Math.random() * 6);
    lfo.start();
    return { gain, pan };
  }

  private schedule() {
    const context = this.context;
    if (!context) {
      return;
    }
    // Back from a pause: carry on from now instead of catching up at once.
    this.nextStep = Math.max(this.nextStep, context.currentTime);
    while (this.nextStep < context.currentTime + LOOKAHEAD) {
      this.song?.playStep(this.step, this.nextStep, this.mood.night);
      this.playWildlife(this.nextStep);
      this.step++;
      this.nextStep += STEP_SECONDS;
    }
  }

  // Birds by day, crickets by night (not in the rain).
  private playWildlife(time: number) {
    if (this.mood.rain < 0.5 && Math.random() < 0.05) {
      if (this.mood.night) {
        this.cricket(time + Math.random() * STEP_SECONDS);
      } else {
        this.bird(time + Math.random() * STEP_SECONDS);
      }
    }
  }

  // A bubble in the stream: a tiny note sliding up.
  private plip(time: number, { level, pan }: HeardSource) {
    const context = this.context as AudioContext;
    const bubble = context.createOscillator();
    const pitch = 420 + Math.random() * 900;
    bubble.frequency.setValueAtTime(pitch, time);
    bubble.frequency.exponentialRampToValueAtTime(pitch * 1.7, time + 0.06);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level * 0.035, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    bubble
      .connect(gain)
      .connect(panner)
      .connect(this.master as GainNode);
    bubble.start(time);
    bubble.stop(time + 0.09);
  }

  // A twig snapping in the fire: a click of noise, some sharper than others.
  private crackle(time: number, { level, pan }: HeardSource) {
    const context = this.context as AudioContext;
    const length = 0.006 + Math.random() * 0.02;
    const snap = context.createBuffer(
      1,
      Math.ceil(length * context.sampleRate),
      context.sampleRate,
    );
    const data = snap.getChannelData(0);
    for (let index = 0; index < data.length; index++) {
      data[index] = (Math.random() * 2 - 1) * (1 - index / data.length) ** 2;
    }
    const source = context.createBufferSource();
    source.buffer = snap;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400 + Math.random() * 3200;
    const gain = context.createGain();
    gain.gain.value = level * (0.08 + Math.random() ** 3 * 0.5);
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    source
      .connect(filter)
      .connect(gain)
      .connect(panner)
      .connect(this.master as GainNode);
    source.start(time);
  }

  private bird(time: number) {
    const context = this.context as AudioContext;
    const gain = context.createGain();
    gain.connect(this.reverb as ConvolverNode);
    gain.connect(this.master as GainNode);
    const base = 2600 + Math.random() * 1600;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let index = 0; index < notes; index++) {
      const start = time + index * 0.13;
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(base, start);
      oscillator.frequency.exponentialRampToValueAtTime(
        base * 1.5,
        start + 0.07,
      );
      const chirp = context.createGain();
      chirp.gain.setValueAtTime(0, start);
      chirp.gain.linearRampToValueAtTime(0.025, start + 0.02);
      chirp.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);
      oscillator.connect(chirp).connect(gain);
      oscillator.start(start);
      oscillator.stop(start + 0.12);
    }
  }

  private cricket(time: number) {
    const context = this.context as AudioContext;
    for (let index = 0; index < 3; index++) {
      const start = time + index * 0.06;
      const oscillator = context.createOscillator();
      oscillator.frequency.value = 4400;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.012, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);
      oscillator.connect(gain).connect(this.master as GainNode);
      oscillator.start(start);
      oscillator.stop(start + 0.05);
    }
  }
}
