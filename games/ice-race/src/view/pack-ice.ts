import { BufferAttribute, BufferGeometry, Group, Mesh, type Material, type Object3D } from 'three';
import { PACK_ICE } from '../sim/pack-ice.ts';
import { modelReader } from '../../../../arctic-engine/assets/models.ts';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { Calving } from './calving.ts';
import { Coast, deepIce, isOpen, isTaken, level, stony } from './coast.ts';
import { Collapse } from './collapse.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { isBuilt, Land, sealsNear } from './land.ts';
import { hung } from './banner.ts';
import type { Setting } from './setting.ts';
import { lift } from './swell.ts';

let wall: Object3D | undefined;
/** The landscape of the course through the pack ice, with the glacier that comes down. */
export const PACK_ICE_SETTING: Setting = {
  course: PACK_ICE, stony, level, deepIce, isTaken, isBuilt, quay: () => 0, raise: () => 0,
  isOpen: (s, side) => sealsNear(s, side) || isOpen(s, side),
  async load() { wall ??= (await modelReader()('ice/glacier-wall.glb')).scene; },
  async build({ noise, height, spray, sound, banner, mountains }) {
    const root = new Group(), land = new Land(noise, height, mountains, wall!); await breathe(); const coast = new Coast(noise, height); await breathe();
    const calving = new Calving(land.walls, iceMaterial(noise, { snow: 0.55, light: 0x5fb2da, deep: 0x0c4a80, glow: 0.12 }), spray, sound); calving.root.userData.moves = true;
    const collapse = new Collapse(land.slabs, land.old, iceMaterial(noise, { snow: 0.4, light: 0xa9d9e6, deep: 0x2b86ad, glow: 0.12, rough: 0.3, geology: 'glacier' }), iceMaterial(noise, { snow: 1, light: 0xd3e8ef, deep: 0x4aa0c4, glow: 0.08, floats: lift }), height, spray, sound);
    root.add(gate(iceMaterial(noise, { snow: 0.9, light: 0xb4e4f1, deep: 0x2f86b0, glow: 0.12 }), banner), land.root, coast.root, calving.root, collapse.root);
    return { root, update(time, eye, height, falls, collapses, seconds) { calving.update(falls, seconds, eye); collapse.update(collapses, seconds, eye, height); land.update(time, eye, height); coast.update(time, height); } };
  },
};

/** An arch of ice over the start, with a chequered banner. */
function gate(material: Material, banner: Material) {
  const N = 72, M = 18, at: number[] = [], index: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j < M; j++) {
    const a = -0.12 + (i / N) * (Math.PI + 0.24), b = (j / M) * 6.2832, foot = Math.abs(Math.cos(a)), r = (1.05 + 2.5 * foot ** 5) * (1 + 0.16 * Math.sin(a * 9 + Math.cos(b) * 2) + 0.1 * Math.sin(a * 23 + b * 3) + 0.07 * Math.sin(b * 5 - a * 14));
    at.push(Math.cos(a) * (20 + Math.cos(b) * r), Math.sin(a) * (9.4 + Math.cos(b) * r), Math.sin(b) * r * 1.25);
    if (i < N) { const k = i * M + j, l = i * M + ((j + 1) % M); index.push(k, l, k + M, l, l + M, k + M); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals();
  const p = PACK_ICE.pointAt(0), arch = new Group(), ice = new Mesh(g, material); ice.castShadow = ice.receiveShadow = true; arch.add(ice, hung(banner));
  arch.position.set(p.x, 0, p.z); arch.rotation.y = Math.atan2(p.tx, p.tz); return arch;
}
