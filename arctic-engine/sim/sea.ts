/**
 * The waves of an open sea: a few long trains that run through each other. They follow from the time alone, so the server, all browsers and
 * the shader of the water have the same ones. `h` is the height of the water, `sx` and `sz` how it slopes, `up` how fast it rises.
 */
export interface Train { /** Metres from crest to crest. */ long: number; /** Metres from the middle to a crest. */ high: number; /** Where it runs to, in radians from +x towards +z. */ way: number }
export interface Wave { a: number; kx: number; kz: number; w: number; phase: number; long: number }
export interface Sea { waves: readonly Wave[]; /** Height of the highest crest there can be. */ top: number }
/** Crests are sharper than troughs: this much of a wave of half the length lies on top. */
export const SHARP = 0.17;
const G = 9.8;

export const makeSea = (trains: readonly Train[]): Sea => ({
  waves: trains.map(({ long, high, way }, n) => { const k = (2 * Math.PI) / long; return { a: high, kx: k * Math.cos(way), kz: k * Math.sin(way), w: Math.sqrt(G * k), phase: n * 2.4, long }; }),
  top: trains.reduce((sum, t) => sum + t.high * (1 + SHARP), 0),
});

export function seaAt(sea: Sea, t: number, x: number, z: number) {
  let h = 0, sx = 0, sz = 0, up = 0;
  for (const { a, kx, kz, w, phase } of sea.waves) {
    // The wave of half the length follows from the sine and cosine of the long one.
    const p = kx * x + kz * z - w * t + phase, s = Math.sin(p), c = Math.cos(p), turn = -a * s * (1 + 4 * SHARP * c);
    h += a * (c + SHARP * (2 * c * c - 1)); sx += turn * kx; sz += turn * kz; up -= turn * w;
  }
  return { h, sx, sz, up };
}
/** Only the height, for the many places where nothing else is asked. */
export function seaHigh({ waves }: Sea, t: number, x: number, z: number) {
  let h = 0;
  for (let n = 0; n < waves.length; n++) { const v = waves[n]!, c = Math.cos(v.kx * x + v.kz * z - v.w * t + v.phase); h += v.a * (c + SHARP * (2 * c * c - 1)); }
  return h;
}
