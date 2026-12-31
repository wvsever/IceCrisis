/** Broken ice adrift far out: brash in long streaks along the wind, growlers, and pans pushed over each other. None of it is near enough to swim to. */
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { chunk, plate, remnant, smooth, value } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { NOISE } from '../../../../arctic-engine/tsl/noise.ts';
import { distant } from './air.ts';
import { BERGS } from './bergs.ts';
import { GLACIER } from './land.ts';

/** Nearer than this to the middle nothing drifts. The arena ends at 43 and a bear swims some 40 metres. */
export const FREE = 100;
/** Which way the wind blows. */
const WX = 0.83, WZ = 0.558;
/** How much ice there is at a place, 0 to 1: long bands with open water between them, more of it further out, and most in front of the glacier. */
const thick = (x: number, z: number) => {
  const r = Math.hypot(x, z), a = Math.atan2(z, x) - GLACIER.at, along = x * WX + z * WZ, across = z * WX - x * WZ, band = value(along * 0.0062 + 40, across * 0.021 + 40, 81) * 0.7 + value(along * 0.024 + 40, across * 0.07 + 40, 82) * 0.3;
  return Math.min(1, smooth(0.5, 0.66, band + 0.07 * smooth(140, 420, r)) + smooth(0.3, 0.1, Math.abs(a)) * smooth(230, 390, r)) * smooth(FREE, FREE + 45, r);
};

export async function drift() {
  let seed = 4711; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const root = new Group(), white = distant(iceMaterial(NOISE, { light: 0xcfe6ee, deep: 0x4f9dbd, glow: 0.07, snow: 0.95 })), blue = distant(iceMaterial(NOISE, { light: 0x9fd3e2, deep: 0x1f7099, glow: 0.12, snow: 0.45 })); root.name = 'drift';
  const up = new Vector3(0, 1, 0), tip = new Quaternion(), turn = new Quaternion(), axis = new Vector3();
  const kinds = [
    // Shape, how many, nearest and furthest, least and most across, height as a part of that, how far it may tip, and how far its middle lies above the water.
    { g: chunk(3), m: white, many: 2400, from: FREE, to: 480, least: 0.45, most: 3.2, high: 0.55, tilt: 0.5, sits: 0.1 }, { g: chunk(8), m: blue, many: 420, from: FREE, to: 420, least: 0.5, most: 2.2, high: 0.6, tilt: 0.7, sits: 0.1 },
    { g: remnant(5, true, 2), m: white, many: 150, from: FREE + 8, to: 420, least: 1.8, most: 6, high: 0.42, tilt: 0.1, sits: 0 }, { g: remnant(12, false, 2), m: blue, many: 90, from: FREE + 14, to: 460, least: 1.6, most: 5, high: 0.65, tilt: 0.15, sits: 0 },
    { g: plate(6, 9, 0.16), m: white, many: 900, from: 150, to: 520, least: 2.5, most: 13, high: 0.8, tilt: 0.03, sits: 0.025 }, { g: plate(14, 7, 0.2), m: white, many: 700, from: 130, to: 480, least: 1.2, most: 5, high: 1, tilt: 0.42, sits: 0.1 },
  ];
  for (const { g, m, many, from, to, least, most, high, tilt, sits } of kinds) {
    const list: Matrix4[][] = [[], [], [], []], lone = many < 200; let count = 0;
    for (let tries = 0; count < many && tries < many * 40; tries++) {
      const a = random() * 6.2832, r = Math.sqrt(from * from + random() * (to * to - from * from)), x = Math.cos(a) * r, z = Math.sin(a) * r; if (random() > thick(x, z) + (lone ? 0.12 : 0.004)) continue;
      if (BERGS.some((b) => Math.hypot(x - Math.cos(b.way) * b.far, z - Math.sin(b.way) * b.far) < b.long * 0.55)) continue;
      const size = least + (most - least) * random() ** 3, tall = size * high * (0.7 + 0.6 * random());
      tip.setFromAxisAngle(axis.set(random() - 0.5, 0, random() - 0.5).normalize(), random() * tilt); turn.setFromAxisAngle(up, random() * 6.2832);
      count++; list[Math.floor(a / 1.5708) & 3]!.push(new Matrix4().compose(new Vector3(x, lone ? 0 : tall * sits, z), tip.clone().multiply(turn), new Vector3(size, tall, size * (0.6 + 0.4 * random()))));
    }
    // A quarter of the way around each, so what lies behind the camera is left out.
    for (const part of list) if (part.length) { const o = new InstancedMesh(g, m, part.length); part.forEach((q, n) => o.setMatrixAt(n, q)); o.computeBoundingSphere(); root.add(o); }
    await breathe();
  }
  return root;
}
