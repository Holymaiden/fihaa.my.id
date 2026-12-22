'use client';

import { useProgress } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import type { Object3D } from 'three';
import { HalfFloatType, WebGLRenderTarget } from 'three';

import { useWorldStore } from '../../store/world-store';

// A driver that never reports its shaders as done must not lock the door.
const COMPILE_LIMIT_MS = 8000;
// Frames drawn with nothing culled, so every texture and geometry reaches
// the GPU, then a few normal ones to let the picture settle.
const UPLOAD_FRAMES = 3;
const SETTLE_FRAMES = 8;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Mounted beside the models inside the scene's Suspense, so it only starts
// once they have all loaded. Compiles the shaders and draws everything once,
// then opens the entrance.
const SceneWarmup = () => {
  const loading = useProgress((state) => state.active);
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const setReady = useWorldStore((state) => state.setReady);

  useEffect(() => {
    if (loading || useWorldStore.getState().ready) {
      return;
    }
    let cancelled = false;
    const unculled: Object3D[] = [];
    const restoreCulling = () => {
      unculled.forEach((object) => (object.frustumCulled = true));
      unculled.length = 0;
    };
    const drawFrames = async (count: number) => {
      for (let frame = 0; frame < count && !cancelled; frame++) {
        invalidate();
        await new Promise(requestAnimationFrame);
      }
    };

    const warmUp = async () => {
      // Shaders depend on the target's colour space: compile for the HDR
      // buffer the composer draws into, not for the screen.
      const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
      const previous = gl.getRenderTarget();
      gl.setRenderTarget(target);
      const compiled = gl.compileAsync(scene, camera);
      gl.setRenderTarget(previous);
      await Promise.race([compiled, wait(COMPILE_LIMIT_MS)]);
      target.dispose();
      if (cancelled) {
        return;
      }
      scene.traverse((object) => {
        if (object.frustumCulled) {
          object.frustumCulled = false;
          unculled.push(object);
        }
      });
      await drawFrames(UPLOAD_FRAMES);
      restoreCulling();
      await drawFrames(SETTLE_FRAMES);
      if (!cancelled) {
        performance.mark('world:ready');
        setReady();
      }
    };
    void warmUp();

    return () => {
      cancelled = true;
      restoreCulling();
    };
  }, [loading, gl, scene, camera, invalidate, setReady]);

  return null;
};

export default SceneWarmup;
