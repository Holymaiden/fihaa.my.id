'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useId } from 'react';
import { LuVolumeX } from 'react-icons/lu';

import type { WorldContent } from '@/lib/content/types';

import { useWorldStore } from '../store/world-store';

interface WorldEntranceProps {
  content: WorldContent;
}

const RING_RADIUS = 47;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

// Stars for the wait, before the scene can draw its own: x%, y%, radius px.
const STARS = [
  [8, 22, 1.2],
  [14, 61, 0.8],
  [19, 9, 1],
  [23, 38, 1.6],
  [28, 74, 1],
  [34, 17, 0.8],
  [38, 88, 1.2],
  [45, 6, 1.4],
  [52, 81, 0.8],
  [57, 15, 1],
  [63, 69, 1.4],
  [68, 28, 0.8],
  [73, 91, 1],
  [77, 11, 1.6],
  [82, 52, 1],
  [87, 33, 1.2],
  [91, 77, 0.8],
  [95, 14, 1],
];
const STAR_SKY = STARS.map(
  ([x, y, radius]) =>
    `radial-gradient(circle at ${x}% ${y}%, var(--color-world-crystal) ${radius}px, transparent ${radius + 1}px)`,
).join(', ');

// The doorway into the world. It stays shut (black, with a ring filling
// round the button) until every asset is loaded and the scene is warmed up;
// then the scene shows through as glowing outlines. The visitor's click also
// lets the browser play the music.
const WorldEntrance = ({ content }: WorldEntranceProps) => {
  const { copy, profile } = content;
  const entered = useWorldStore((state) => state.entered);
  const enterWorld = useWorldStore((state) => state.enterWorld);
  const setSoundOn = useWorldStore((state) => state.setSoundOn);
  const ready = useWorldStore((state) => state.ready);
  const outlined = useWorldStore((state) => state.outlined);
  const progress = useWorldStore((state) => state.loadProgress);
  const statusId = useId();

  const enter = (withSound: boolean) => {
    if (!ready) {
      return;
    }
    setSoundOn(withSound);
    enterWorld();
  };

  // All files in, but shaders and textures still on their way to the GPU.
  const preparing = !ready && progress >= 100;
  const percent = ready ? 100 : Math.min(99, Math.floor(progress));
  const status = ready
    ? copy.entranceSound
    : preparing
      ? copy.preparingScene
      : `${copy.loadingAssets} ${percent}%`;

  return (
    <AnimatePresence>
      {!entered && (
        <motion.div
          key="entrance"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="absolute inset-0 z-30 text-light"
        >
          <div
            aria-hidden
            style={{ backgroundImage: STAR_SKY }}
            className={`absolute inset-0 bg-black transition-opacity duration-1000 motion-reduce:transition-none ${
              !ready ? '' : outlined ? 'opacity-0' : 'opacity-70'
            }`}
          />

          <div className="absolute left-1/2 top-1/2 size-36 -translate-x-1/2 -translate-y-1/2">
            <button
              type="button"
              // The entrance is the only thing to do here. While loading it
              // stays focusable (aria-disabled), so focus isn't lost.
              autoFocus
              aria-disabled={!ready}
              aria-describedby={statusId}
              aria-label={
                ready ? `${copy.start}: ${copy.enterWorld}` : copy.enterWorld
              }
              onClick={() => enter(true)}
              className={`flex size-full items-center justify-center rounded-full bg-dark/95 text-lg font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-light ${
                ready
                  ? 'hover:bg-accent hover:text-dark'
                  : 'cursor-progress text-light/70'
              }`}
            >
              {ready ? copy.start : `${percent}%`}
            </button>
            <svg
              aria-hidden
              viewBox="0 0 100 100"
              className="pointer-events-none absolute inset-0 -rotate-90"
              fill="none"
              strokeWidth={1.5}
            >
              <circle
                cx={50}
                cy={50}
                r={RING_RADIUS}
                className="stroke-light/15"
              />
              <circle
                cx={50}
                cy={50}
                r={RING_RADIUS}
                className="stroke-accent transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH * (1 - percent / 100)}
              />
            </svg>
          </div>

          <div className="absolute inset-x-0 top-1/2 mt-24 flex flex-col items-center gap-1 px-6 text-center text-sm text-light/90">
            <p id={statusId} className="rounded-md bg-black/60 px-3 py-1">
              {status}
            </p>
            {/* Announced once, not on every percent. */}
            <p role="status" className="sr-only">
              {ready ? copy.sceneReady : copy.loading}
            </p>
            {ready && (
              <button
                type="button"
                onClick={() => enter(false)}
                className="flex min-h-11 items-center gap-1.5 rounded-md bg-black/60 px-3 underline decoration-light/40 underline-offset-2 hover:decoration-light focus-visible:outline-2 focus-visible:outline-light"
              >
                <LuVolumeX aria-hidden />
                {copy.enterSilently}
              </button>
            )}
          </div>

          <div className="absolute bottom-10 left-6 right-6 md:left-12">
            <h1 className="text-3xl font-semibold text-shadow-lg md:text-5xl">
              {profile.name}
            </h1>
            <p className="mt-2 text-base text-light/90 text-shadow-lg md:text-lg">
              {profile.role}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default WorldEntrance;
