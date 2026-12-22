// The world's music, composed for it and played live: a slow folk tune in
// D dorian, in 6/8. A lute picks the chords, a wooden flute carries the
// melody, a soft drone and a hand drum sit underneath. One step = an
// eighth note.

export const midiToHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

export const STEP_SECONDS = 60 / 150;
const STEPS_PER_BAR = 6;
const BARS_PER_SECTION = 8;

type Chord = [root: number, third: number, fifth: number];
const DM: Chord = [50, 53, 57];
const C: Chord = [48, 52, 55];
const F: Chord = [53, 57, 60];
const G: Chord = [55, 59, 62];
const AM: Chord = [45, 48, 52];

// Notes as [pitch, length in steps]; null rests. Each bar adds up to 6.
type Phrase = [note: number | null, steps: number][];

interface Section {
  chords: Chord[];
  // null: the lute plays alone.
  melody: Phrase[] | null;
}

const VERSE_CHORDS = [DM, C, DM, AM, F, C, G, DM];
const CHORUS_CHORDS = [F, G, DM, C, F, C, AM, DM];

const VERSE: Phrase[] = [
  [
    [74, 2],
    [77, 1],
    [81, 3],
  ],
  [
    [79, 2],
    [76, 1],
    [72, 3],
  ],
  [
    [74, 1],
    [76, 1],
    [77, 1],
    [81, 2],
    [79, 1],
  ],
  [
    [76, 5],
    [null, 1],
  ],
  [
    [77, 2],
    [79, 1],
    [81, 3],
  ],
  [
    [84, 2],
    [79, 1],
    [76, 3],
  ],
  [
    [74, 2],
    [76, 1],
    [71, 3],
  ],
  [
    [74, 5],
    [null, 1],
  ],
];

const CHORUS: Phrase[] = [
  [
    [81, 3],
    [84, 2],
    [81, 1],
  ],
  [
    [83, 2],
    [79, 1],
    [79, 3],
  ],
  [
    [81, 1],
    [79, 1],
    [77, 1],
    [74, 3],
  ],
  [
    [76, 2],
    [79, 1],
    [76, 3],
  ],
  [
    [77, 1],
    [79, 1],
    [81, 1],
    [84, 3],
  ],
  [
    [83, 1],
    [79, 1],
    [76, 1],
    [79, 3],
  ],
  [
    [76, 2],
    [72, 1],
    [69, 3],
  ],
  [
    [74, 5],
    [null, 1],
  ],
];

// The flute rests every other section, so the tune never wears thin.
const SONG: Section[] = [
  { chords: VERSE_CHORDS, melody: null },
  { chords: VERSE_CHORDS, melody: VERSE },
  { chords: CHORUS_CHORDS, melody: CHORUS },
  { chords: CHORUS_CHORDS, melody: null },
  { chords: VERSE_CHORDS, melody: VERSE },
];

// Which chord tone the lute picks on each step, an octave up from `+12`.
const PICKING: [tone: 0 | 1 | 2, lift: number][] = [
  [0, 0],
  [2, 0],
  [0, 12],
  [1, 12],
  [0, 12],
  [2, 0],
];

const PLUCK_SECONDS = 2.6;

export class FolkMusic {
  // Plucked strings, worked out once per pitch.
  private readonly strings = new Map<number, AudioBuffer>();

  constructor(
    private readonly context: AudioContext,
    private readonly output: AudioNode,
  ) {}

  playStep(step: number, time: number, night: boolean) {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const beat = step % STEPS_PER_BAR;
    const { chords, melody } =
      SONG[Math.floor(bar / BARS_PER_SECTION) % SONG.length];
    const chord = chords[bar % BARS_PER_SECTION];

    if (beat === 0) {
      chord.forEach((note) => this.drone(note, time));
    }

    // A few notes left out and slightly late, as fingers do.
    const [tone, lift] = PICKING[beat];
    // The lute steps back while the flute is singing.
    const rests = night || melody ? 0.4 : 0.15;
    if (beat === 0 || Math.random() > rests) {
      const late = Math.random() * 0.018;
      this.pluck(
        chord[tone] + lift,
        time + late,
        (beat === 0 ? 0.075 : 0.045) * (melody ? 0.75 : 1),
      );
    }

    if (melody && !night && beat % 3 === 0) {
      this.drum(time, beat === 0 ? 0.16 : 0.07);
    }

    let start = 0;
    for (const [note, steps] of melody?.[bar % BARS_PER_SECTION] ?? []) {
      if (start === beat && note !== null) {
        this.flute(note, time, {
          length: steps * STEP_SECONDS,
          level: night ? 0.055 : 0.08,
        });
      }
      start += steps;
    }
  }

  // Karplus-Strong: a burst of noise circling a delay line one wave long,
  // softened a little every time round, rings like a gut string.
  pluck(note: number, time: number, level: number) {
    const { context } = this;
    const frequency = midiToHz(note);
    const period = Math.round(context.sampleRate / frequency);
    let string = this.strings.get(note);
    if (!string) {
      const length = Math.floor(context.sampleRate * PLUCK_SECONDS);
      string = context.createBuffer(1, length, context.sampleRate);
      const data = string.getChannelData(0);
      let previous = 0;
      for (let index = 0; index < period; index++) {
        previous = previous * 0.55 + (Math.random() * 2 - 1) * 0.45;
        data[index] = previous * 2;
      }
      for (let index = period; index < length; index++) {
        const before = index > period ? data[index - period - 1] : 0;
        data[index] = (data[index - period] + before) * 0.4985;
      }
      this.strings.set(note, string);
    }
    const source = context.createBufferSource();
    source.buffer = string;
    // The averaging adds half a sample to each round; tune it back.
    source.playbackRate.value =
      (frequency * (period + 0.5)) / context.sampleRate;
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.setTargetAtTime(0, time + 1.2, 0.4);
    source.connect(gain).connect(this.output);
    source.start(time);
  }

  private flute(
    note: number,
    time: number,
    { length, level }: { length: number; level: number },
  ) {
    const { context } = this;
    const end = time + length;
    const frequency = midiToHz(note);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.07);
    gain.gain.setTargetAtTime(level * 0.8, time + 0.1, 0.3);
    gain.gain.setTargetAtTime(0, end - 0.05, 0.05);
    gain.connect(this.output);

    // Vibrato comes in on held notes.
    const vibrato = context.createOscillator();
    vibrato.frequency.value = 5.1;
    const depth = context.createGain();
    depth.gain.setValueAtTime(0, time);
    depth.gain.linearRampToValueAtTime(14, time + 0.9);
    vibrato.connect(depth);

    const stop = end + 0.3;
    for (const [harmonic, share] of [
      [1, 1],
      [2, 0.2],
      [3, 0.09],
    ]) {
      const oscillator = context.createOscillator();
      oscillator.frequency.value = frequency * harmonic;
      // Blown up to pitch from just below.
      oscillator.detune.setValueAtTime(-35, time);
      oscillator.detune.linearRampToValueAtTime(0, time + 0.08);
      depth.connect(oscillator.detune);
      const part = context.createGain();
      part.gain.value = share;
      oscillator.connect(part).connect(gain);
      oscillator.start(time);
      oscillator.stop(stop);
    }
    vibrato.start(time);
    vibrato.stop(stop);
  }

  private drone(note: number, time: number) {
    const { context } = this;
    const length = STEP_SECONDS * STEPS_PER_BAR;
    const oscillator = context.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.value = midiToHz(note);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.035, time + 0.9);
    gain.gain.setValueAtTime(0.035, time + length);
    gain.gain.linearRampToValueAtTime(0, time + length + 0.9);
    const soft = context.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 600;
    oscillator.connect(soft).connect(gain).connect(this.output);
    oscillator.start(time);
    oscillator.stop(time + length + 1);
  }

  private drum(time: number, level: number) {
    const { context } = this;
    const skin = context.createOscillator();
    skin.frequency.setValueAtTime(120, time);
    skin.frequency.exponentialRampToValueAtTime(58, time + 0.12);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);
    skin.connect(gain).connect(this.output);
    skin.start(time);
    skin.stop(time + 0.35);
  }
}
