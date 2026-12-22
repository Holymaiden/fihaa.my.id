'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { Pass } from 'postprocessing';
import { useEffect, useMemo } from 'react';
import type {
  PerspectiveCamera,
  Texture,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { Color, ShaderMaterial, Uniform, Vector2 } from 'three';

import { VISUAL } from '../../config/visual';
import { useEffectsEnabled } from '../../hooks/use-effects-enabled';
import type { WorldPalette } from '../../hooks/use-world-palette';
import { useWorldStore } from '../../store/world-store';

// The entrance look: the live scene redrawn as glowing ink lines on black,
// under a field of stars and inside a wavering frame. On entering, the real
// colours spread out from the centre.
//
// Two edge detectors:
// - depth: the raw depth of a flat surface changes linearly across the
//   screen, so its Laplacian is zero on planes and spikes at silhouettes
//   and creases. Dividing by (1 - depth) makes it independent of distance.
// - brightness: a Sobel filter on log luminance draws bark, water and
//   flowers.

const { outline } = VISUAL.post;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D inputBuffer;
  uniform sampler2D depthBuffer;
  uniform vec2 texelSize;
  uniform vec2 cameraRange;
  uniform vec3 ink;
  uniform float uTime;
  uniform float uReveal;
  varying vec2 vUv;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
      mix(hash(cell + vec2(0.0, 1.0)), hash(cell + 1.0), f.x),
      f.y
    );
  }

  float depthAt(vec2 offset) {
    return texture2D(depthBuffer, vUv + offset * texelSize).r;
  }

  float lumaAt(vec2 offset) {
    vec3 color = max(texture2D(inputBuffer, vUv + offset * texelSize).rgb, 0.0);
    return log2(dot(color, vec3(0.2126, 0.7152, 0.0722)) + 0.03);
  }

  float starField(vec2 p) {
    vec2 cell = floor(p);
    float seed = hash(cell);
    vec2 centre = 0.2 + 0.6 * vec2(hash(cell + 7.1), hash(cell + 19.7));
    float size = mix(0.03, 0.09, hash(cell + 3.3));
    float glow = smoothstep(size, 0.0, length(fract(p) - centre));
    return glow * step(0.72, seed) * (0.7 + 0.3 * sin(uTime * 1.3 + seed * 90.0));
  }

  void main() {
    vec4 scene = texture2D(inputBuffer, vUv);
    float aspect = texelSize.y / texelSize.x;
    vec2 centred = (vUv - 0.5) * vec2(aspect, 1.0);

    // How far the colours have spread, with a ragged rim.
    float rim = length(centred) + (noise(centred * 7.0) - 0.5) * 0.12;
    float front = uReveal * (0.5 * length(vec2(aspect, 1.0)) + 0.35) - 0.15;
    float inked = smoothstep(front - 0.02, front + 0.14, rim);
    if (inked <= 0.0) {
      gl_FragColor = scene;
      return;
    }

    float depth = depthAt(vec2(0.0));
    float curve = abs(
      4.0 * depth
      - depthAt(vec2(1.0, 0.0)) - depthAt(vec2(-1.0, 0.0))
      - depthAt(vec2(0.0, 1.0)) - depthAt(vec2(0.0, -1.0))
    ) / max(1.0 - depth, 1e-5);
    float silhouette = smoothstep(0.02, 0.16, curve);

    float nw = lumaAt(vec2(-1.0, 1.0));
    float n = lumaAt(vec2(0.0, 1.0));
    float ne = lumaAt(vec2(1.0, 1.0));
    float w = lumaAt(vec2(-1.0, 0.0));
    float e = lumaAt(vec2(1.0, 0.0));
    float sw = lumaAt(vec2(-1.0, -1.0));
    float s = lumaAt(vec2(0.0, -1.0));
    float se = lumaAt(vec2(1.0, -1.0));
    float detail = smoothstep(0.9, 4.5, length(vec2(
      ne + 2.0 * e + se - nw - 2.0 * w - sw,
      nw + 2.0 * n + ne - sw - 2.0 * s - se
    )));

    float near = cameraRange.x;
    float far = cameraRange.y;
    float distance = near * far / (far - depth * (far - near));
    float air = 1.0 - smoothstep(FADE_FROM, FADE_TO, distance);

    // Bright things (water, flowers) draw towards white; fire and crystals,
    // brighter still, keep their own colour.
    float luma = dot(max(scene.rgb, 0.0), vec3(0.2126, 0.7152, 0.0722));
    vec3 line = mix(ink, vec3(1.0), 0.75 * smoothstep(0.45, 1.1, luma));
    float strength = max(silhouette * 0.8, detail) * air;
    vec3 drawn = line * strength;
    drawn += scene.rgb * smoothstep(1.4, 3.0, luma) * air * 0.6;
    drawn += ink * 0.012;

    // Stars only where there is open sky.
    float open = smoothstep(FADE_FROM, FADE_TO, distance);
    drawn += vec3(0.75, 1.0, 0.95) * open * (
      starField(centred * 16.0) + 0.6 * starField(centred * 31.0 + 5.0)
    );

    // The frame: a rectangle whose edge wanders like smoke. Dark outside.
    vec2 edge = min(vUv, 1.0 - vUv) * vec2(aspect, 1.0);
    // Smooth minimum, so the corners are round.
    float blend = max(0.22 - abs(edge.x - edge.y), 0.0) / 0.22;
    float border = min(edge.x, edge.y) - blend * blend * 0.055;
    vec2 drift = centred + 0.09 * vec2(
      noise(centred * 5.0 + uTime * 0.06),
      noise(centred * 5.0 + 9.0 - uTime * 0.05)
    );
    // Tamer on portrait screens, which have less width to give away.
    float narrow = min(aspect, 1.0);
    float wander = narrow * (noise(drift * 4.2 + vec2(uTime * 0.05, 0.0)) * 0.19
      + noise(drift * 13.0 - vec2(0.0, uTime * 0.07)) * 0.025);
    float side = border - wander + 0.075 * narrow;
    drawn *= smoothstep(-0.03, 0.02, side);
    // Brighter in some stretches than others, like a lit wisp.
    float wisp = 0.25 + 0.75 * noise(drift * 6.0 + 40.0);
    drawn += ink * wisp
      * (0.45 * exp(-abs(side) * 380.0) + 0.09 * exp(-abs(side) * 60.0));

    // A bright rim leads the colours outwards.
    float wave = inked * (1.0 - inked) * 4.0 * step(0.001, uReveal);
    vec3 color = mix(scene.rgb, drawn, inked) + ink * wave * 0.7;
    gl_FragColor = vec4(color, scene.a);
  }
`;

class OutlineInkPass extends Pass {
  readonly material: ShaderMaterial;

  constructor() {
    super('OutlineInkPass');
    this.needsDepthTexture = true;
    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      defines: {
        FADE_FROM: outline.fade[0].toFixed(1),
        FADE_TO: outline.fade[1].toFixed(1),
      },
      uniforms: {
        inputBuffer: new Uniform<Texture | null>(null),
        depthBuffer: new Uniform<Texture | null>(null),
        texelSize: new Uniform(new Vector2()),
        cameraRange: new Uniform(new Vector2()),
        ink: new Uniform(new Color()),
        uTime: new Uniform(0),
        uReveal: new Uniform(0),
      },
    });
    this.fullscreenMaterial = this.material;
  }

  setDepthTexture(depthTexture: Texture) {
    this.material.uniforms.depthBuffer.value = depthTexture;
  }

  render(
    renderer: WebGLRenderer,
    inputBuffer: WebGLRenderTarget,
    outputBuffer: WebGLRenderTarget | null,
  ) {
    this.material.uniforms.inputBuffer.value = inputBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : outputBuffer);
    renderer.render(this.scene, this.camera);
  }

  setSize(width: number, height: number) {
    (this.material.uniforms.texelSize.value as Vector2).set(
      1 / width,
      1 / height,
    );
  }
}

// Moves the clock and the reveal; switches the pass off (it then costs
// nothing) once the colours have covered the screen.
const updatePass = (
  pass: OutlineInkPass,
  camera: PerspectiveCamera,
  { revealed, time }: { revealed: number; time: number },
) => {
  const { uniforms } = pass.material;
  (uniforms.cameraRange.value as Vector2).set(camera.near, camera.far);
  uniforms.uTime.value = time;
  uniforms.uReveal.value = revealed;
  pass.enabled = revealed < 1;
};

// For use inside <EffectComposer>.
const OutlineInk = ({ palette }: { palette: WorldPalette }) => {
  const pass = useMemo(() => new OutlineInkPass(), []);
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const invalidate = useThree((state) => state.invalidate);
  const entered = useWorldStore((state) => state.entered);
  const effects = useEffectsEnabled();

  const setOutlined = useWorldStore((state) => state.setOutlined);

  useEffect(() => () => pass.dispose(), [pass]);
  useEffect(() => {
    setOutlined(true);
    return () => setOutlined(false);
  }, [setOutlined]);
  useEffect(() => {
    (pass.material.uniforms.ink.value as Color).set(palette.crystalGlow);
    invalidate();
  }, [pass, palette, entered, invalidate]);

  useFrame(({ clock }) => {
    const { transition } = useWorldStore.getState();
    const seconds = transition
      ? (performance.now() - transition.at) / 1000
      : Infinity;
    const progress = Math.min(1, seconds / outline.revealSeconds);
    updatePass(pass, camera, {
      // Still scenes (effects off) switch at once.
      revealed: !entered ? 0 : effects ? progress * progress : 1,
      time: effects ? clock.elapsedTime : 0,
    });
  });

  return <primitive object={pass} dispose={null} />;
};

export default OutlineInk;
