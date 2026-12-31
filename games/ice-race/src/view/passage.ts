/** The landscape of Icebreaker Passage: pack ice at dusk, a ship under way in the lead, and drifting ice on the way back. */
import { Group, Vector3 } from 'three';
import { PASSAGE } from '../sim/passage.ts';
import { hung } from './banner.ts';
import type { Light } from './light.ts';
import { mountains } from './mountain.ts';
import type { Setting } from './setting.ts';
import { Brash } from './brash.ts';
import { Smoke } from './smoke.ts';
import { Wash } from './wash.ts';

/** The sun touches the horizon ahead of the ship; behind it the night comes up. */
export const DUSK: Light = {
  sun: new Vector3(0.93, 0.085, -0.36).normalize(), colour: 0xff9a58, strength: 1.9, horizon: [0.12, 0.15, 0.27], glow: [0.95, 0.36, 0.1], high: [0.055, 0.085, 0.2], top: [0.012, 0.026, 0.085],
  shine: [0.24, 0.1, 0.035], glare: [1, 0.55, 0.26], dim: [0.075, 0.085, 0.15], lit: [0.8, 0.36, 0.24], below: [0.1, 0.12, 0.19], ambient: 1.3, exposure: 1.1, air: [0.5, 0.52, 0.66], through: 0.4,
  mirrorSun: [0.55, 0.26, 0.12], mirrorSky: [0.2, 0.25, 0.42],
};

const { nearest, pointAt } = PASSAGE;
export const PASSAGE_SETTING: Setting = {
  course: PASSAGE, light: DUSK, stony: () => 0, level: () => 0, deepIce: () => 0.3, quay: () => 0, raise: () => 0, isOpen: () => false, isTaken: () => false,
  isBuilt: (x, z) => nearest(x, z).far < 30,
  async build({ banner, renderer, spray }) {
    const root = new Group(); root.add(mountains(DUSK));
    const start = pointAt(0), gate = new Group(); gate.add(hung(banner)); gate.position.set(start.x, 0, start.z); gate.rotation.y = Math.atan2(start.tx, start.tz); root.add(gate);
    const brash = await Brash.open({ renderer }, PASSAGE); const wash = new Wash({ spray }), smoke = await Smoke.open({ renderer }, PASSAGE); root.add(brash.root, wash.root, smoke.root);
    return { root, update(time, eye, height, _falls, _collapses, seconds, traffic) { const ship = PASSAGE.movingAt(traffic.tick)[0]!; for (const e of [brash, wash, smoke]) e.update(time, seconds, eye, height, traffic, ship); } };
  },
};
