// Brownish noise: softer than white, closer to wind, rain and breath.
export const noiseBuffer = (context: AudioContext, seconds: number) => {
  const buffer = context.createBuffer(
    1,
    context.sampleRate * seconds,
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let index = 0; index < data.length; index++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.04 * white) / 1.04;
    data[index] = last * 3.5;
  }
  return buffer;
};
