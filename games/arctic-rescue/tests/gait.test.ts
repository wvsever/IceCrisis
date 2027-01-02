import { readFileSync } from 'node:fs';
import { Vector3, type Group, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ADULT } from '../../../arctic-engine/sim/walker.ts';
import { TOP } from '../../../arctic-engine/sim/floes.ts';
import { CUB } from '../src/sim/rescue.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import { ClipBlender } from '../../../arctic-engine/creatures/clips.ts';
import { climbing } from '../../../arctic-engine/creatures/climb.ts';
import { cycleLength, Gait } from '../../../arctic-engine/creatures/gait.ts';

const top = new URL('../../../', import.meta.url), text = (path: string) => readFileSync(new URL(path, top), 'utf8');
/** The very bears that Arctic Rescue shows, without their pictures, which Node cannot read. */
async function bear(id: string): Promise<Group> {
  const revision = new RegExp(`'${id}': '([0-9a-f]{64})'`).exec(text('games/arctic-rescue/models.ts'))![1]!, about = JSON.parse(text(`3d-factory/development/assets/${id}/${revision}/descriptor.json`)) as { files: { role: string; path: string }[] };
  const bytes = readFileSync(new URL(about.files.find((f) => f.role === 'runtime-glb')!.path, top)), size = bytes.readUInt32LE(12), json = JSON.parse(bytes.toString('utf8', 20, 20 + size)) as Record<string, unknown> & { meshes: { primitives: { material?: number }[] }[] };
  for (const key of ['images', 'textures', 'samplers', 'materials']) delete json[key]; for (const m of json.meshes) for (const p of m.primitives) delete p.material;
  let head = Buffer.from(JSON.stringify(json)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, ' ')]); const start = Buffer.from(bytes.subarray(0, 20)), rest = bytes.subarray(20 + size); start.writeUInt32LE(20 + head.length + rest.length, 8); start.writeUInt32LE(head.length, 12);
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(Buffer.concat([start, head, rest])).buffer, ''); scene.animations = animations; return scene;
}
const models: Record<string, Group> = {};
beforeAll(async () => { models.adult = await bear('polar-bear-cub'); models.cub = await bear('polar-bear-young'); });

/** How high the joint of the toes lies over the ground when the paw stands on it, for a bear of size 1. */ const REST = 0.0275;
/** How far a paw on the ground slips in 400 pictures of a bear that keeps one speed, as a share of the way that the bear covers meanwhile. */
function slip(model: Object3D, size: number, speed: number) {
  const clips = new ClipBlender(model), gait = new Gait(model, clips, size), at = new Vector3(), tips = ['fingersL', 'fingersR', 'toesL', 'toesR'].map((n) => model.getObjectByName(n)!), dt = 1 / 240; model.scale.setScalar(size); model.position.set(0, 0, 0);
  const rows: [number, number][][] = tips.map(() => []);
  for (let n = 0; n < 400; n++) { clips.show(gait.go(speed, dt), 1); model.position.z += speed * dt; model.updateMatrixWorld(true); tips.forEach((tip, k) => { at.setFromMatrixPosition(tip.matrixWorld); rows[k]!.push([at.y, at.z]); }); }
  let slid = 0, seen = 0; for (const row of rows) for (let n = 1; n < row.length; n++) if (row[n]![0] < REST * size && row[n - 1]![0] < REST * size) { slid += Math.abs(row[n]![1] - row[n - 1]![1]); seen++; }
  clips.dispose(); model.scale.setScalar(1); model.position.z = 0; return { share: slid / (seen * speed * dt), seen, pace: gait.phase / (400 * dt) };
}

describe('the gaits of the bears', () => {
  it('measures how far a clip carries a bear', () => {
    expect(cycleLength(models.adult!, 'walk')).toBeCloseTo(0.4225, 2); expect(cycleLength(models.adult!, 'run')).toBeCloseTo(1.002, 2); expect(cycleLength(models.adult!, 'gallop')).toBeCloseTo(1.62, 2);
    expect(cycleLength(models.cub!, 'walk')).toBeCloseTo(0.3, 2); expect(cycleLength(models.cub!, 'run')).toBeCloseTo(0.95, 2); expect(cycleLength(models.cub!, 'gallop')).toBe(0);
  });
  // The speeds of Arctic Rescue, Last Bear Standing and Last Ice, each with the size of its bear.
  it.each([['adult', 1.7, 6.2], ['adult', 1.7, 2.4], ['adult', 1.6, 6.2], ['adult', 1.6, 2.4], ['adult', 1.7, 5.8], ['adult', 1.7, 1], ['cub', 0.82, 2.4], ['cub', 0.82, 1.3]] as const)('keeps the paws of the %s of size %f in place at %f metres a second', (who, size, speed) => {
    const { share, seen, pace } = slip(models[who]!, size, speed); expect(seen).toBeGreaterThan(150); expect(share).toBeLessThan(0.08); expect(pace).toBeLessThan(3.2);
  });
  it('goes backwards, and only walks when it is told to', () => {
    const clips = new ClipBlender(models.adult!), gait = new Gait(models.adult!, clips, 1); expect(gait.go(-3, 0.1, true)).toMatchObject({ walk: 1, run: 0, gallop: 0 }); expect(gait.phase).toBeLessThan(0); expect(gait.go(0, 0.1)).toMatchObject({ idle: 1, walk: 0 }); clips.dispose();
  });
  it('leaves the bear as it stands', () => { const toes = models.adult!.getObjectByName('toesL')!, before = toes.quaternion.clone(); cycleLength(models.adult!, 'walk'); expect(toes.quaternion.equals(before)).toBe(true); });
});

describe('climbing out of the water', () => {
  it.each([['adult', 1.7, ADULT, 0], ['cub', 0.82, CUB, 0], ['cub', 0.82, CUB, 0.9]] as const)('the %s of size %f holds the edge with its fore paws and does not go through the ice', (who, size, body, corner) => {
    const model = models[who]!, clips = new ClipBlender(model), at = new Vector3(), way = { cx: 0, cz: (body.reach + 0.75 + corner) / body.climb }, edge = body.reach, floor = TOP + REST * size; model.scale.setScalar(size);
    const held: number[] = []; let last = -9, lastY = -9;
    for (let n = 0; n <= body.climb; n++) {
      const c = climbing(way, -0.42, n, body.climb, size); clips.at('climb', c.part * clips.length('climb'), false); clips.show({ climb: 1 }, 1);
      model.position.set(0, c.y, way.cz * n + c.ahead); model.updateMatrixWorld(true);
      if (n) { expect(model.position.z - last).toBeGreaterThan(-0.04 * size); expect(c.y - lastY).toBeLessThan(0.12 * size); } last = model.position.z; lastY = c.y;
      if (n / body.climb < 0.24) continue;
      for (const name of ['fingersL', 'fingersR']) { at.setFromMatrixPosition(model.getObjectByName(name)!.matrixWorld); expect(at.y).toBeGreaterThan(floor - 0.03 * size); if (n / body.climb < 0.36) { expect(at.z).toBeGreaterThan(edge); held.push(at.z); } }
      // The chest stays above the ice, once it is over it.
      at.setFromMatrixPosition(model.getObjectByName('chest')!.matrixWorld); if (at.z > edge) expect(at.y).toBeGreaterThan(TOP + 0.06 * size);
    }
    expect(Math.max(...held) - Math.min(...held)).toBeLessThan(0.05 * size); expect(last).toBeCloseTo(edge + 0.5 * size, 5); expect(lastY).toBeCloseTo(TOP, 5); clips.dispose(); model.scale.setScalar(1); model.position.set(0, 0, 0);
  });
});
