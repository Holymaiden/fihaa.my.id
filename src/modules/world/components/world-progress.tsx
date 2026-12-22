'use client';

import { useProgress } from '@react-three/drei';
import { useEffect } from 'react';

import { useWorldStore } from '../store/world-store';

interface WorldProgressProps {
  label: string;
}

// Passes the loader's progress on to the entrance screen (which lives
// outside the three.js bundle), and shows a small notice for anything that
// loads after the visitor is in.
const WorldProgress = ({ label }: WorldProgressProps) => {
  const { active, progress, loaded } = useProgress();
  const entered = useWorldStore((state) => state.entered);
  const setLoadProgress = useWorldStore((state) => state.setLoadProgress);

  useEffect(() => {
    setLoadProgress(progress);
  }, [progress, setLoadProgress]);

  // Performance mark for load-time measurements (see 14-rilis.md).
  useEffect(() => {
    if (!active && loaded > 0) {
      performance.mark('world:assets-ready');
    }
  }, [active, loaded]);

  if (!active || !entered) {
    return null;
  }

  return (
    <div
      role="status"
      className="pointer-events-none absolute inset-x-0 top-16 mx-auto w-fit rounded-md bg-light/90 px-3 py-1.5 text-sm text-neutral-700 dark:bg-dark/90 dark:text-neutral-300"
    >
      {label} {Math.round(progress)}%
    </div>
  );
};

export default WorldProgress;
