import { Box3, Mesh, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { RALLY_CAR } from '../../../arctic-engine/sim/car.ts';
import { readModel } from '../../../tools/assets/vite.ts';
import { MODELS } from '../models.ts';
import { unpacked, WHEEL } from '../src/view/car.ts';
import { layered, LONGEST } from '../src/view/hair.ts';

describe('The car as it is seen', () => {
  let body: Object3D, wheel: Object3D, driver: Object3D, steering: Object3D;
  beforeAll(async () => {
    const data = readModel('rally-car', MODELS['rally-car']), { scene } = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, '');
    [body, wheel, driver, steering] = ['body', 'wheel', 'driver', 'steering'].map((name) => { const o = scene.getObjectByName(name)!; o.removeFromParent(); return unpacked(o); }) as [Object3D, Object3D, Object3D, Object3D];
  });
  it('has the size that the rules give it', () => {
    const { min, max } = new Box3().setFromObject(body), { body: out, front, rear, wheel: round } = RALLY_CAR, w = new Box3().setFromObject(wheel);
    expect(max.z).toBeGreaterThan(out.nose - 0.08); expect(max.z).toBeLessThan(out.nose + 0.05); expect(min.z).toBeGreaterThan(out.tail - 0.08); expect(min.z).toBeLessThan(out.tail + 0.05); expect(min.y).toBeGreaterThan(0.05);
    expect(w.max.y).toBeCloseTo(round.radius, 2); expect(w.getCenter(new Vector3()).length()).toBeLessThan(0.01); expect(front + rear + 2 * round.radius).toBeLessThan(max.z - min.z);
  });
  it('leaves room for the wheels as they steer and as the springs press', () => {
    // Only the flaps and the arches come near a wheel, and nothing of the body lies inside one that hangs straight.
    const p = new Vector3(); let inside = 0;
    body.traverse((o) => { if (!(o instanceof Mesh)) return; const at = o.geometry.attributes.position!; for (let n = 0; n < at.count; n++) { p.fromBufferAttribute(at, n); for (const z of [RALLY_CAR.front, -RALLY_CAR.rear]) if (Math.abs(Math.abs(p.x) - RALLY_CAR.side) < 0.1 && Math.hypot(p.y - RALLY_CAR.wheel.radius, p.z - z) < RALLY_CAR.wheel.radius) inside++; } });
    expect(inside).toBe(0);
  });
  it('takes few draws', () => {
    const names = (o: Object3D) => { const all: string[] = []; o.traverse((m) => { if (m instanceof Mesh) all.push((m.material as { name: string }).name); }); return all.sort(); };
    expect(names(body)).toEqual(['glass', 'lamp', 'paint', 'parts', 'tail']); expect(names(wheel)).toEqual(['parts']); expect(names(driver)).toEqual(['parts']); expect(names(steering)).toEqual(['parts']);
  });
  it('has a driver who fits under the roof, holds the wheel and keeps the shoulders still as it turns', () => {
    const box = new Box3().setFromObject(driver); expect(box.max.y).toBeLessThan(1.33); expect(box.min.y).toBeGreaterThan(0.3); expect(box.min.x).toBeGreaterThan(0); expect(box.max.x).toBeLessThan(0.7);
    const { geometry: g } = steering as Mesh, at = g.attributes.position!, goes = g.attributes.uv!, p = new Vector3(), middle = new Vector3(...WHEEL.at), axis = new Vector3(...WHEEL.axis); let held = 0, still = 0;
    expect(axis.length()).toBeCloseTo(1, 6);
    for (let n = 0; n < at.count; n++) {
      p.fromBufferAttribute(at, n); const share = goes.getY(n); if (p.z < -0.25) { expect(share).toBeLessThan(0.15); still++; }
      if (share < 0.999) continue; held++; p.sub(middle); expect(p.length()).toBeLessThan(0.28);
    }
    expect(held).toBeGreaterThan(300); expect(still).toBeGreaterThan(20);
  });
  it('gives the driver a coat on its head and arms, and none on the steering wheel', () => {
    const skin = (steering as Mesh).geometry, few = layered(skin, 1), coat = layered(skin, 3), { position: at, _hair: way, uv } = coat.attributes, p = new Vector3(), box = new Box3(), long = new Vector3();
    expect(coat.index!.count).toBe(few.index!.count * 3); expect(few.index!.count / 3).toBeLessThan(4500); expect(few.index!.count).toBeLessThan(skin.index!.count);
    for (let n = 0; n < at!.count; n++) { box.expandByPoint(p.fromBufferAttribute(at!, n)); expect(long.fromBufferAttribute(way!, n).length() * LONGEST).toBeLessThan(0.07); }
    expect([...new Set(Array.from({ length: uv!.count }, (_, n) => uv!.getX(n).toFixed(3)))]).toEqual(['0.333', '0.667', '1.000']);
    expect(box.max.y).toBeGreaterThan(1.2); expect(box.max.y).toBeLessThan(1.34); expect(box.max.x - box.min.x).toBeLessThan(0.7);
  });
});
