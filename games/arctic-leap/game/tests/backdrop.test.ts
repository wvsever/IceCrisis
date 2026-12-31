import { afterEach, expect, test, vi } from 'vitest';
import { composeBackdrop, createBackdrop, EDGE, loadBackdrop, throughAir, type Pixels } from '../src/rendering/backdrop';
import { AURORA, DAYLIGHT, GOLDEN_HOUR, LIGHTS, VPT_NEUTRAL } from '../src/rendering/light';
import { rangeOf } from '../src/rendering/panorama';
import { horizonRadiance } from '../src/rendering/sky';

/** `at` gives red, green and blue for a column, and a row counted from the top. */
const picture = (width: number, height: number, at: (x: number, y: number) => readonly number[]): Pixels => ({
  width, height, data: Uint8Array.from(Array.from({ length: width * height }, (_, i) => [...at(i % width, Math.floor(i / width)), 255]).flat()),
});
const linear = (v: number) => v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test('near land keeps its colour, far land goes over into the haze of the sky behind it', () => {
  const columns = 16, rows = 4, colour = picture(columns, rows, () => [180, 180, 180]);
  for (const light of Object.values(LIGHTS)) {
    const near = composeBackdrop(colour, picture(columns, rows, () => [0, 255, 0]), light), far = composeBackdrop(colour, picture(columns, rows, () => [255, 255, 0]), light);
    const range = rangeOf(light), day = [1, 0.94, 0.86], sun = light.sun.color.toArray();
    for (let c = 0; c < columns; c++) {
      const haze = horizonRadiance(EDGE + 2 * Math.PI * (c + 0.5) / columns, light), at = ((rows - 1) * columns + c) * 4;
      for (let n = 0; n < 3; n++) {
        const own = linear(180) * 1.4 * (light.night ? sun[n]! / day[n]! : 1), through = throughAir(18, n as 0 | 1 | 2, light.greyAir);
        expect(Math.abs(linear(near.data[at + n]!) * range - own), `${light.name} near`).toBeLessThan(0.01 * range);
        expect(Math.abs(linear(far.data[at + n]!) * range - (haze[n]! + (own - haze[n]!) * through)), `${light.name} far`).toBeLessThan(0.01 * range);
      }
    }
  }
});

test('clear air takes away blue first, cloudy air all colours alike', () => {
  const clear = ([0, 1, 2] as const).map((n) => throughAir(9, n)), grey = ([0, 1, 2] as const).map((n) => throughAir(9, n, true));
  expect(clear[0]!).toBeGreaterThan(clear[1]!);
  expect(clear[1]!).toBeGreaterThan(clear[2]!);
  expect(grey[0]! - grey[2]!).toBeLessThan(0.02);
  for (const v of [...clear, ...grey]) expect(v > 0 && v < 1).toBe(true);
});

test('a low sun lifts only the sides of the land that it reaches', () => {
  const land = picture(16, 4, () => [0, 255, 0]), at = (rgb: readonly number[]) => composeBackdrop(picture(16, 4, () => rgb), land, GOLDEN_HOUR).data[(3 * 16 + 5) * 4]!;
  const without = (rgb: readonly number[]) => composeBackdrop(picture(16, 4, () => rgb), land, { ...GOLDEN_HOUR, sunlitLand: 0 }).data[(3 * 16 + 5) * 4]!;
  expect(at([150, 120, 100])).toBeGreaterThan(without([150, 120, 100]) + 15);
  expect(at([60, 70, 90])).toBe(without([60, 70, 90]));
});

test('the picture stands upright, and keeps its place under a sun from another side', () => {
  // Land in one column, a quarter turn clockwise from the left edge, and only in the lowest row.
  const land = picture(64, 8, (x, y) => [10, x === 16 && y === 7 ? 255 : 0, 0]), colour = picture(64, 8, () => [90, 90, 90]);
  for (const light of [DAYLIGHT, AURORA]) {
    const { data } = composeBackdrop(colour, land, light), covered = Array.from({ length: 64 * 8 }, (_, i) => i).filter((i) => data[i * 4 + 3]);
    expect(covered).toEqual([47]); // the lowest row comes first, and headings run the other way
    const mesh = createBackdrop({ columns: 64, rows: 8, data }, light), position = mesh.geometry.getAttribute('position'), uv = mesh.geometry.getAttribute('uv');
    mesh.updateMatrixWorld();
    // The corner of the cylinder closest to that column, seen from the bear.
    let best = 0;
    for (let i = 0; i < uv.count; i++) if (Math.abs(uv.getX(i) - 47.5 / 64) < Math.abs(uv.getX(best) - 47.5 / 64)) best = i;
    const v = mesh.position.clone().fromBufferAttribute(position as never, best).applyMatrix4(mesh.matrixWorld), heading = Math.atan2(v.x, v.z), wanted = EDGE - 2 * Math.PI * 16.5 / 64;
    expect(Math.abs(Math.atan2(Math.sin(heading - wanted), Math.cos(heading - wanted)))).toBeLessThan(0.05);
  }
});

test('pictures of different sizes are refused', () => {
  expect(() => composeBackdrop(picture(4, 2, () => [0, 0, 0]), picture(4, 1, () => [0, 0, 0]), DAYLIGHT)).toThrow('differ in size');
});

test('every light asks for its own picture; without one the land is painted', async () => {
  const asked: string[] = [], warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return new Response(null, { status: 404 }); });
  for (const light of Object.values(LIGHTS)) expect(await loadBackdrop('b/', light)).toBeNull();
  expect(asked.filter((u) => u.endsWith('.webp'))).toEqual(['b/fjord-daylight.webp', 'b/fjord-overcast.webp', 'b/fjord-golden-hour.webp', 'b/fjord-aurora.webp']);
  expect(warn).toHaveBeenCalledTimes(4);
  // The reference light for measurements and the temporary shapes have none, which is no problem to report.
  expect(await loadBackdrop('b/', VPT_NEUTRAL)).toBeNull();
  expect(await loadBackdrop(undefined, DAYLIGHT)).toBeNull();
  expect(warn).toHaveBeenCalledTimes(4);
});

test('a browser that hands out noise instead of pixels gets the painted land', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', async () => new Response('x'));
  vi.stubGlobal('createImageBitmap', async () => ({ width: 2, height: 1, close() {} }));
  let noise = 0;
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return { drawImage() {}, getImageData: () => ({ width: 2, height: 1, data: new Uint8ClampedArray([9, 255, 0, 255, 9, 255, noise, 255]) }) }; } });
  expect(await loadBackdrop('b/', DAYLIGHT)).toMatchObject({ columns: 2, rows: 1 });
  noise = 1;
  expect(await loadBackdrop('b/', DAYLIGHT)).toBeNull();
  expect(warn).toHaveBeenCalledOnce();
});
