'use client';

import { VAULT_PROPS } from '../../config/props';
import KitModel from './kit-model';

// The treasure the dragon guards.
const VaultProps = () => (
  <>
    {VAULT_PROPS.map((placement, index) => (
      <KitModel key={index} kit="vault" placement={placement} />
    ))}
  </>
);

export default VaultProps;
