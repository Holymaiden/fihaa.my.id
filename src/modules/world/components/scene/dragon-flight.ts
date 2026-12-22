import { CatmullRomCurve3, Vector3 } from 'three';

import { VAULT, vaultAnchor } from '../../config/island';

// Where the dragon goes, in the island frame: from its lair, once round the
// island high above the castle (so it never crosses the labels or a card),
// down onto the floating islet, and later back to the lair.

const { angle: LAIR_ANGLE } = VAULT;
const TURN = Math.PI * 2;

const at = (angle: number, radius: number, height: number) =>
  new Vector3(Math.sin(angle) * radius, height, Math.cos(angle) * radius);

export interface Perch {
  position: Vector3;
  // Which way it faces when settled (y rotation).
  yaw: number;
}

const anchor = new Vector3(...vaultAnchor());
export const LAIR: Perch = {
  position: anchor.clone().add(at(LAIR_ANGLE - 0.75, 1.5, 0)),
  yaw: LAIR_ANGLE + 0.25,
};

const CRUISE = { radius: 17, height: 13.6 };
const STEP = Math.PI / 5;

export interface Flight {
  curve: CatmullRomCurve3;
  seconds: number;
}

const SPEED = 7.5;

const toFlight = (points: Vector3[]): Flight => {
  const curve = new CatmullRomCurve3(points, false, 'centripetal');
  curve.arcLengthDivisions = 400;
  return { curve, seconds: curve.getLength() / SPEED };
};

export const buildFlights = (
  touchdown: Perch,
  departure: Perch,
): { out: Flight; back: Flight } => {
  const { position: top } = touchdown;
  const { position: leave } = departure;
  const isletAngle = Math.atan2(top.x, top.z);
  // Angle travelled from the lair to the islet, plus one full round.
  const ahead = ((((isletAngle - LAIR_ANGLE) % TURN) + TURN) % TURN) + TURN;
  const round: Vector3[] = [];
  for (let turn = 2.2; turn < ahead - 0.5; turn += STEP) {
    round.push(
      at(
        LAIR_ANGLE + turn,
        CRUISE.radius,
        CRUISE.height + Math.sin(turn * 1.7) * 0.6,
      ),
    );
  }
  const reach = Math.hypot(top.x, top.z);
  return {
    out: toFlight([
      LAIR.position,
      // Straight out from under the rim before climbing past it.
      at(LAIR_ANGLE + 0.04, 17, VAULT.height + 0.5),
      at(LAIR_ANGLE + 0.35, 24, VAULT.height + 4),
      at(LAIR_ANGLE + 0.95, 26, 4),
      at(LAIR_ANGLE + 1.6, 21, 10.5),
      ...round,
      at(isletAngle - 0.15, reach + 7, top.y + 3.2),
      at(isletAngle, reach + 2.5, top.y + 1.4),
      top,
    ]),
    back: toFlight([
      leave,
      leave.clone().add(at(departure.yaw, 3.5, 1.5)),
      at(isletAngle + 0.7, 19, top.y + 4),
      at(isletAngle + 1.5, 23, top.y + 2),
      at(LAIR_ANGLE - 0.8, 26, 3),
      at(LAIR_ANGLE - 0.25, 23, VAULT.height + 3),
      at(LAIR_ANGLE - 0.05, 17, VAULT.height + 1),
      LAIR.position,
    ]),
  };
};

// Share of the way covered at share `u` of the time: speeds up over the
// first `ramp` of it, cruises, and slows down over the last.
export const cruise = (u: number, ramp: number): number => {
  const area = 2 * ramp * (1 - ramp);
  if (u < ramp) {
    return (u * u) / area;
  }
  if (u > 1 - ramp) {
    return 1 - (1 - u) ** 2 / area;
  }
  return (u - ramp / 2) / (1 - ramp);
};
