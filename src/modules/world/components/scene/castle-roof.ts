import type { Material } from 'three';
import { Color } from 'three';

// The castle's roofs share their materials and texture with its walls, so
// they can't be tinted by material. A roof is picked out as what is dark in
// the texture and faces upwards; doors and windows are dark but upright.
// The texture's own light and dark is kept, so the tiles still show.

export const CASTLE_MATERIALS = ['.001', '.002', '.003', 'material'];
export const roofColor = { value: new Color() };

export const paintRoof = (material: Material) => {
  if (material.userData.roofPainted) {
    return;
  }
  material.userData.roofPainted = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRoof = roofColor;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRoof;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float light = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          float up = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
          float roof = (1.0 - smoothstep(0.09, 0.2, light)) * smoothstep(0.08, 0.2, up);
          diffuseColor.rgb = mix(
            diffuseColor.rgb,
            uRoof * clamp(light * 14.0, 0.0, 1.6),
            roof
          );
        }`,
      );
  };
  material.needsUpdate = true;
};
