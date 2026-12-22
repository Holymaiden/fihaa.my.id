'use client';

import { islandHeight } from '../../config/island';
import { VISUAL } from '../../config/visual';
import type { WorldPalette } from '../../hooks/use-world-palette';
import { meadowSpots } from './meadow-life';
import RisingParticles from './rising-particles';

const { embers } = VISUAL;

const ORIGINS = meadowSpots(embers.count, 911).flatMap(([x, z]) => [
  x,
  islandHeight(x, z) + 0.2,
  z,
]);

// Little orange embers drifting up from the meadow at night.
const MeadowEmbers = ({ palette }: { palette: WorldPalette }) => (
  <RisingParticles
    origins={ORIGINS}
    seconds={embers.seconds}
    rise={embers.rise}
    blow={embers.blow}
    size={embers.size}
    waver={0.5}
    color={palette.fireEdge}
    opacity={1}
    glow={embers.glow}
  />
);

export default MeadowEmbers;
