import { describe, expect, it } from 'vitest';
import { AnimationClip, Bone, Group, Object3D, Vector3 } from 'three';
import { Driver, FLOOR, WHEEL_AT, WHEEL_LEAN, WHEEL_TURN } from '../src/view/driver.ts';
import { readModel } from '../../../tools/assets/vite.ts';
import { MODELS } from '../models.ts';

/** The bones of the bear, read from its file. */
function bones() {
  const file = readModel('polar-bear-cub', MODELS['polar-bear-cub']), json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { scene?: number; scenes: { nodes: number[] }[]; nodes: { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[] };
  const make = (n: number): Object3D => { const d = json.nodes[n]!, o = new Bone(); o.name = (d.name ?? '').replace(/[.[\]:/]/g, ''); if (d.translation) o.position.fromArray(d.translation); if (d.rotation) o.quaternion.fromArray(d.rotation as [number, number, number, number]); if (d.scale) o.scale.fromArray(d.scale); for (const c of d.children ?? []) o.add(make(c)); return o; };
  const scene = new Group(); for (const n of json.scenes[json.scene ?? 0]!.nodes) scene.add(make(n)); return scene;
}

describe('the bear at the wheel', () => {
  const driver = new Driver({ scene: bones(), animations: [new AnimationClip('idle', 1, [])] }, false), at = (name: string) => { driver.root.updateMatrixWorld(true); return driver.root.getObjectByName(name)!.getWorldPosition(new Vector3()); };
  const middle = WHEEL_AT.clone().setY(WHEEL_AT.y - FLOOR), axis = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(1, 0, 0), WHEEL_LEAN);
  it('keeps both paws where the rim goes, however far it is turned', () => {
    driver.steer(0); const rest = { pawL: at('pawL'), pawR: at('pawR') };
    for (let helm = -1; helm <= 1.001; helm += 0.05) { driver.steer(helm); for (const paw of ['pawL', 'pawR'] as const) { const want = rest[paw].clone().sub(middle).applyAxisAngle(axis, helm * WHEEL_TURN).add(middle); expect(at(paw).distanceTo(want), `${paw} at ${helm.toFixed(2)}`).toBeLessThan(0.025); } }
  });
  it('moves the arms and leaves the legs', () => {
    driver.steer(-1); const a = { pawL: at('pawL'), elbow: at('forearmL'), foot: at('footL') }; driver.steer(1);
    expect(at('pawL').distanceTo(a.pawL)).toBeGreaterThan(0.3); expect(at('forearmL').distanceTo(a.elbow)).toBeGreaterThan(0.05); expect(at('footL').distanceTo(a.foot)).toBe(0);
  });
});

it('keeps its paws on the wheel while it looks around and leans against the engine', () => {
  const driver = new Driver({ scene: bones(), animations: [new AnimationClip('idle', 1, [])] }, false), at = (name: string) => { driver.root.updateMatrixWorld(true); return driver.root.getObjectByName(name)!.getWorldPosition(new Vector3()); };
  for (const helm of [-1, -0.4, 0, 0.7, 1]) for (const brace of [-1, 1]) {
    driver.steer(helm); const want = [at('pawL'), at('pawR')], head = at('head');
    driver.look(helm, 0.6, brace, 0, true); [at('pawL'), at('pawR')].forEach((p, n) => expect(p.distanceTo(want[n]!)).toBeLessThan(0.03)); expect(at('head').distanceTo(head)).toBeGreaterThan(0.01);
  }
});
