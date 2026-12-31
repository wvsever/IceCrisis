import { Color, type Mesh } from 'three';
import { expect, test, vi } from 'vitest';
import { MARK_LIGHT } from '../src/rendering/cue-light';
import { coverStrength, groundLight, lightBehind, mixedCover, shownLight } from '../src/rendering/picture-mix';
import { Cues } from '../src/rendering/cues';
import { filmHighlightShoulder } from '../src/rendering/film';
import { DAYLIGHT } from '../src/rendering/light';
import * as nodeScene from '../src/rendering/node-scene';
import { floePose } from '../src/simulation/course';
import { createGame, predictJump } from '../src/simulation/simulation';
import { makeCourse, makeFloe, standAt } from './helpers';

type RGB = [number, number, number];
const times = (m: readonly RGB[], c: RGB) => m.map((row) => row[0] * c[0] + row[1] * c[1] + row[2] * c[2]) as RGB;
const curve = (x: number) => 15.5 * x ** 6 - 40.14 * x ** 5 + 31.96 * x ** 4 - 6.868 * x ** 3 + 0.4298 * x ** 2 + 0.1191 * x - 0.00232;
/** The film of the game at the exposure of daylight, AgX as in Three: from light to the picture, 0 to 1. */
function film({ r, g, b }: Color): RGB {
  let c = times([[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0113], [0.0164, 0.0880, 0.8956]], [r, g, b].map((v) => v * DAYLIGHT.exposure) as RGB);
  c = times([[0.8566, 0.0951, 0.0483], [0.1373, 0.7612, 0.1014], [0.1119, 0.0768, 0.8113]], c)
    .map((v) => curve(Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) + 12.47393) / 16.5)))) as RGB;
  c = times([[1.1271, -0.1106, -0.0165], [-0.1413, 1.1578, -0.0165], [-0.1413, -0.1106, 1.2519]], c).map((v) => Math.max(0, v) ** 2.2) as RGB;
  c = times([[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]], c).map((v) => 1.2 * Math.min(1, Math.max(0, v)) ** 1.9) as RGB;
  return new Color(...filmHighlightShoulder(c)).convertLinearToSRGB().toArray() as RGB;
}

test('the short form of the film stays close to the film for grey light', () => {
  for (const light of [0.03, 0.05, 0.1, 0.18, 0.3, 0.5, 0.7, 1, 2, 3.85]) {
    expect(Math.abs(film(new Color(light, light, light))[1] - shownLight(light)), String(light)).toBeLessThan(0.04);
    expect(lightBehind(shownLight(light))).toBeCloseTo(light, 6);
  }
});

test('the light of the marks and of the ground looks like the colours that were chosen', () => {
  const far = (light: Color, hex: number) => { const wanted = new Color(hex).convertLinearToSRGB().toArray(); return Math.max(...film(light).map((v, i) => Math.abs(v - wanted[i]!))); };
  expect(far(MARK_LIGHT.ring, 0xffffff)).toBeLessThan(0.03);
  expect(far(MARK_LIGHT.shade, 0x0f3560)).toBeLessThan(0.05);
  expect(far(MARK_LIGHT.water, 0xff5a4f)).toBeLessThan(0.08);
  // The film has no green and yellow that are as strong.
  expect(far(MARK_LIGHT.safe, 0x3ddc84)).toBeLessThan(0.16);
  expect(far(MARK_LIGHT.uncertain, 0xffc53d)).toBeLessThan(0.15);
  expect(far(groundLight('snow', 1).steep, 0xc6d2dc)).toBeLessThan(0.05);
  expect(far(groundLight('water', 1).steep, 0x245874)).toBeLessThan(0.05);
});

test('every node mark is told what it lies on', () => {
  const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)]), state = createGame(course), poses = course.floes.map((f) => floePose(f, 0));
  const update = vi.fn(), nodes = { ...nodeScene, createNodeMark: (hidden: boolean, share?: number) => ({ ...nodeScene.createNodeMark(hidden, share), update }) };
  standAt(course, state, 0, { x: 0, z: 2 });
  const jump = predictJump(course, 0, course.floes[0]!, state.bear.position, 0.65, 0, Math.PI / 4);
  for (const share of [1, 0.4]) for (const verdict of ['safe', 'uncertain', 'water'] as const) {
    const cues = new Cues(course, 1, nodes, share);
    cues.update({ ...jump, verdict }, state.bear.position, false, poses, 0.016);
    const mark = cues.group.children.find((g) => g.visible && g.children.length === 2)!;
    const told = () => mark.children.map((mesh) => { update.mockClear(); (mesh as Mesh).onBeforeRender(...([] as unknown as Parameters<Mesh['onBeforeRender']>)); return update.mock.calls[0]!; });
    const [seen, through] = told();
    expect(seen![1]).toMatchObject({ r: MARK_LIGHT[verdict].r, g: MARK_LIGHT[verdict].g, b: MARK_LIGHT[verdict].b });
    expect(seen![5]).toBe(groundLight(verdict === 'water' ? 'water' : 'snow', share));
    // The bear hides it.
    expect(through![5]).toBe(groundLight('snow', share));
    cues.dispose();
  }
});

test('spray over water covers as much of the picture as in WebGL', () => {
  for (const share of [1, 0.4]) {
    const white = new Color(0.8, 0.8, 0.8), ground = groundLight('water', share).steep, strength = coverStrength(white, ground, share);
    const behind = shownLight(ground.g), own = shownLight(white.g / share);
    for (const cover of [0, 0.1, 0.3, 0.6, 1]) {
      const weaker = mixedCover(cover, strength), seen = shownLight(ground.g * (1 - weaker) + white.g / share * weaker);
      expect(seen).toBeCloseTo(behind + (own - behind) * cover, 6);
    }
  }
});
