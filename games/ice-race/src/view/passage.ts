/** The landscape of Icebreaker Passage: pack ice at dusk, a ship under way in the lead, and drifting ice on the way back. */
import { Group, Matrix4, Vector3 } from 'three';
import { PASSAGE } from '../sim/passage.ts';
import { hung } from './banner.ts';
import { DUSK } from './dusk.ts';
import { Lamps } from './lamps.ts';
import { ABOARD, STANDING } from './lamps-trial.ts';
import { mountains } from './mountain.ts';
import type { Setting } from './setting.ts';

const { nearest, pointAt } = PASSAGE;
export const PASSAGE_SETTING: Setting = {
  course: PASSAGE, light: DUSK, stony: () => 0, level: () => 0, deepIce: () => 0.3, quay: () => 0, raise: () => 0, isOpen: () => false, isTaken: () => false,
  isBuilt: (x, z) => nearest(x, z).far < 30,
  build({ banner, renderer }) {
    const root = new Group(); root.add(mountains(DUSK));
    const start = pointAt(0), gate = new Group(); gate.add(hung(banner)); gate.position.set(start.x, 0, start.z); gate.rotation.y = Math.atan2(start.tx, start.tz); root.add(gate);
    const lamps = new Lamps(renderer, { standing: STANDING, ship: ABOARD }), ship = new Matrix4(), x = new Vector3(), y = new Vector3(0, 1, 0), z = new Vector3(); root.add(lamps.root);
    return Promise.resolve({ root, lamps, update(time, eye, _height, _falls, _collapses, _seconds, traffic) {
      const s = PASSAGE.movingAt(traffic.tick)[0]!; z.set(s.ax, 0, s.az); x.crossVectors(y, z); lamps.update(time, eye, traffic, ship.makeBasis(x, y, z).setPosition(s.x, 0, s.z));
    } });
  },
};
