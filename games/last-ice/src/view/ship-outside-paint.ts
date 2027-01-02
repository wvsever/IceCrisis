import { BufferAttribute, CanvasTexture, Color, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Vector2, type BufferGeometry } from 'three';
import type { V3 } from '../sim/solid';
import { iceMaterial, type IceLook } from './materials';
import type { Look, Photo } from './photos';
import type { Icicles } from './ship-outside-ice';
import { CLOCK, DECK, HOUSE, HULL, ON_ICE, ON_SIGNS, PARTS, POWER, ROOMS, STRIPES } from './ship-outside-shaders';
import { Solid, named } from './solid';
import type { Stage } from './stage';

/** All that is painted on the outside of the ship. */
export class Paint {
  readonly grime = new Grime();
  /** Icicles of the whole ship. */
  drops?: Icicles;
  readonly hull: Solid; readonly house: Solid; readonly deck: Solid; readonly white: Solid; readonly steel: Solid; readonly dark: Solid; readonly red: Solid; readonly orange: Solid; readonly yellow: Solid; readonly chain: Solid; readonly grate: Solid; readonly rubber: Solid; readonly canvas: Solid;
  /** Snow that lies or has been pressed on, clear hanging ice, and the pale ice that has frozen on her. */
  readonly snow: Solid; readonly clear: Solid; readonly crust: Solid; readonly slab: Solid;
  readonly wire: Solid; readonly hemp: Solid;
  constructor(private readonly stage: Stage) {
    this.hull = this.make('paint', { size: 3.4, paint: 1, tint: 0x9a3626, relief: 1.1, extra: HULL });
    this.house = this.make('paint', { size: 3, paint: 1, tint: 0xd8d5ca, relief: 0.9, extra: HOUSE });
    this.deck = this.make('paint', { size: 2.2, paint: 1, tint: 0x4a6258, relief: 1, extra: DECK });
    this.white = this.part(0xd0ccc0, false, { snow: 0.7 });
    this.steel = this.part(0x7c8488);
    this.dark = this.part(0x202427);
    this.red = this.part(0x93281b);
    this.orange = this.part(0xc64d10, false, { round: true, snow: 0.8 });
    this.yellow = this.make('paint', { size: 1.7, paint: 1, tint: 0xc08c1c, extra: STRIPES });
    this.chain = this.make('rust', { size: 0.8, tint: 0xa8a0a0, extra: PARTS });
    this.grate = this.make('grate', { size: 0.9, paint: 0.9, tint: 0x5a6266, snow: 0.35, extra: PARTS });
    this.rubber = this.part(0x101213, false, { rough: 1.1, metal: 0 });
    this.canvas = this.part(0x3c5a4a, false, { metal: 0 });
    this.snow = this.ice({ snow: 1.5, deep: 0x9fb8c6, light: 0xdfe8ec, glow: 0.01, size: 0.5, dust: 0 });
    this.clear = this.ice({ snow: 0, deep: 0x8fb4c4, light: 0xdde9ee, glow: 0.05, wet: 1, own: true, size: 0.3, dust: 0 });
    this.crust = this.ice({ snow: 0.75, deep: 0x7fa0b0, light: 0xd2dde2, glow: 0.02, wet: 0.45, size: 0.45, dust: 0.05 });
    this.slab = this.ice({ snow: 1, deep: 0x5b8ba2, light: 0xc6d6dc, glow: 0.02, wet: 0.15, size: 0.8, dust: 0.2 });
    this.glass = new Solid({ color: 0x05080a, roughness: 0.06, metalness: 0, envMapIntensity: 1.4 }).wear(ROOMS, { noise: stage.noise });
    this.wire = strands(0x5a5f62, 0.6, 0.5); this.hemp = strands(0xb9ae94, 0, 0.95); named('ship', this);
  }
  private make(name: Photo, look: Look): Solid {
    const m = this.stage.photo(name, look), { peeling, rust } = this.stage.models.photos; Object.assign(m.own, { peel: peeling.color, peelN: peeling.normal, rustC: rust.color, grime: this.grime.map }); return m;
  }
  /** Ice that also gets the light of the painted lamps. */
  private ice(look: IceLook): Solid { return iceMaterial(this.stage.noise, look, this.stage.models.photos).wear(ON_ICE); }
  part(tint: number, own = false, look: Look = {}) { return this.make('paint', { size: 1.7, paint: 1, tint, own, extra: PARTS, ...look }); }
  /** Rooms behind glass; see `room` and ROOMS. */
  readonly glass: Solid;
  readonly warn = new Solid({ color: 0x331400, emissive: 0xff8a1c, emissiveIntensity: 3 });
  readonly redLight = new Solid({ color: 0x300400, emissive: 0xff2a14, emissiveIntensity: 4 });
  /** Small lamps with their own battery, which come on when the power fails. */
  readonly spare = new Solid({ color: 0x2c1a10, emissive: 0xff7a3a, emissiveIntensity: 0 });
  /** `k`: 1 with power, 0 without. */
  light(k: number, time: number) {
    POWER.value = k; CLOCK.value = time; this.spare.emissiveIntensity = (1 - k) * 2.6;
    this.warn.emissiveIntensity = k * (time % 1.3 < 0.35 ? 6 : 0.4); this.redLight.emissiveIntensity = k * 4;
  }
}

/** Rope or wire: strands that wind around it. The geometry's coordinates count turns; see `rope`. */
function strands(color: number, metal: number, rough: number): Solid {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, d = x.createImageData(64, 64);
  for (let n = 0; n < 4096; n++) { const u = (n % 64) / 64, v = Math.floor(n / 64) / 64, t = ((u + v) * 3) % 1, h = Math.sin(t * Math.PI), fine = 0.85 + 0.15 * Math.sin((u * 3 - v) * Math.PI * 2 * 4), g = 255 * Math.min(1, 0.16 + 0.84 * h ** 0.6) * fine; d.data.set([g, g, g, 255], n * 4); }
  x.putImageData(d, 0, 0); const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8;
  return new Solid({ color, map: t, bumpMap: t, bumpScale: 3, metalness: metal, roughness: rough });
}

/** What has run down the walls of the bridge building, drawn from the things that it starts at. Red: rust. Green: soot and dirt. Blue: water that froze. */
export class Grime {
  private readonly c = document.createElement('canvas');
  private readonly x: CanvasRenderingContext2D;
  readonly map: CanvasTexture;
  private seed = 77;
  constructor() { this.c.width = this.c.height = 2048; this.x = this.c.getContext('2d')!; this.x.fillStyle = '#000'; this.x.fillRect(0, 0, 2048, 2048); this.x.globalCompositeOperation = 'lighter'; this.map = new CanvasTexture(this.c); this.map.anisotropy = 4; }
  private luck() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  /** Where a point of a wall lies on the sheet: see HOUSE. */
  private find([x, y, z]: V3): [number, number] | undefined {
    if (y < 9 || y > 21) return undefined; const v = (y - 9) * 56;
    if (Math.abs(x) > 6.85 && Math.abs(x) < 7.2 && z > 46 && z < 70) return [(z - 46) * 56, 2048 - v - (x < 0 ? 0 : 672)];
    if (Math.abs(x) < 7 && (Math.abs(z - 46) < 0.2 || Math.abs(z - 70) < 0.2)) return [(x + 7) * 56 + (z < 50 ? 0 : 800), 2048 - v - 1344];
    return undefined;
  }
  /** One streak: `wide` and `long` in metres. */
  drip(at: V3, wide: number, long: number, kind: 'rust' | 'dirt' | 'ice', strong = 1) {
    const p = this.find(at); if (!p) return; const { x } = this, w = wide * 56, l = Math.min(long, at[1] - 9.02) * 56; if (l < 2) return;
    const rgb = kind === 'rust' ? '255,0,0' : kind === 'dirt' ? '0,255,0' : '0,0,255', threads = Math.max(1, Math.round(w / 3));
    for (let n = 0; n < threads; n++) {
      const u = p[0] + (this.luck() - 0.5) * w, h = l * (0.35 + 0.65 * this.luck()), q = 1.2 + this.luck() * Math.min(6, w * 0.4), a = strong * (0.25 + 0.5 * this.luck()), g = x.createLinearGradient(0, p[1], 0, p[1] + h);
      g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.3, `rgba(${rgb},${a * 0.6})`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.beginPath(); x.moveTo(u - q * 0.5, p[1]); x.lineTo(u + q * 0.5, p[1]); x.lineTo(u + q * 0.8, p[1] + h); x.lineTo(u - q * 0.8, p[1] + h); x.fill();
    }
  }
  /** A soft spot, for soot around openings. */
  smudge(at: V3, radius: number, kind: 'dirt' | 'ice', strong = 0.5) { const p = this.find(at); if (!p) return; const r = radius * 56, g = this.x.createRadialGradient(p[0], p[1], 0, p[0], p[1], r), rgb = kind === 'dirt' ? '0,255,0' : '0,0,255'; g.addColorStop(0, `rgba(${rgb},${strong})`); g.addColorStop(1, `rgba(${rgb},0)`); this.x.fillStyle = g; this.x.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); }
}

/** Points a shape's coordinates at one of the eight kinds of room. */
export function room(g: BufferGeometry, n: number): BufferGeometry { const uv = g.attributes.uv!; for (let k = 0; k < uv.count; k++) uv.setXY(k, n + 0.004 + uv.getX(k) * 0.992, uv.getY(k)); return g; }

/** Turns the coordinates of a rod or tube into turns of its strands. `long` and `radius` in metres. */
export function wound(g: BufferGeometry, long: number, radius: number, across: 'x' | 'y' = 'y'): BufferGeometry {
  const uv = g.attributes.uv as BufferAttribute, t = new Vector2(), turns = long / (radius * 11);
  for (let k = 0; k < uv.count; k++) { t.fromBufferAttribute(uv, k); if (across === 'y') uv.setXY(k, t.x, t.y * turns); else uv.setXY(k, t.y, t.x * turns); } return g;
}

/** Lettering and marks, painted on one sheet and stuck on the steel. */
export class Signs {
  private readonly canvas = document.createElement('canvas');
  private readonly x: CanvasRenderingContext2D;
  private left = 0; private top = 0; private high = 0;
  private readonly map: CanvasTexture;
  readonly material: Solid;
  constructor() {
    this.canvas.width = 2048; this.canvas.height = 1024; this.x = this.canvas.getContext('2d')!;
    this.map = new CanvasTexture(this.canvas); this.map.colorSpace = SRGBColorSpace; this.map.anisotropy = 4;
    // Cut out instead of blended: no sorting, and the picture's own smoothing keeps the edges soft. The lamps that are painted into the steel light the letters on it too.
    this.material = new Solid({ name: 'ship signs', map: this.map, roughness: 0.65, metalness: 0, alphaTest: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }).wear(ON_SIGNS);
  }
  private readonly made = new Map<string, BufferGeometry>();
  once(key: string, make: () => BufferGeometry) { let g = this.made.get(key); if (!g) this.made.set(key, g = make()); return g; }
  /** A flat sign of the given size in metres, `res` points to the metre. */
  sheet(wide: number, high: number, res: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void): BufferGeometry {
    const w = Math.ceil(wide * res), h = Math.ceil(high * res); if (this.left + w > 2048) { this.left = 0; this.top += this.high + 4; this.high = 0; }
    const [X, Y] = [this.left, this.top]; this.left += w + 4; this.high = Math.max(this.high, h);
    if (Y + h > 1024) console.warn('ship signs: sheet is full');
    this.x.save(); this.x.translate(X, Y); this.x.beginPath(); this.x.rect(0, 0, w, h); this.x.clip(); draw(this.x, w, h); this.x.restore();
    const g = new PlaneGeometry(wide, high), uv = g.attributes.uv!; for (let n = 0; n < uv.count; n++) uv.setXY(n, (X + uv.getX(n) * w) / 2048, 1 - (Y + (1 - uv.getY(n)) * h) / 1024);
    return g;
  }
  /** Words that are asked for again come from the same place on the sheet. */
  words(text: string, high: number, wide: number, color = '#dcd8cc', res = 90, back?: string): BufferGeometry {
    return this.once(text + high, () => this.sheet(wide, high, res, (x, w, h) => { if (back) { x.fillStyle = back; x.fillRect(0, 0, w, h); } x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${h * (back ? 0.7 : 1.05)}px "Big Shoulders Display", "Arial Narrow", sans-serif`; x.fillText(text, w / 2, h * 0.54, w * 0.96); }));
  }
  /** Weather: paint flakes off the letters. Call it when all signs are made. */
  wear() {
    const { x } = this; let seed = 9; const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.globalCompositeOperation = 'destination-out'; for (let n = 0; n < 2600; n++) { x.globalAlpha = 0.5 + luck() * 0.5; x.beginPath(); x.ellipse(luck() * 2048, luck() * 1024, 0.5 + luck() * luck() * 5, 0.5 + luck() * luck() * 9, 0, 0, 7); x.fill(); }
    x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.2; x.fillStyle = new Color(0x6a3a20).getStyle(); for (let n = 0; n < 500; n++) x.fillRect(luck() * 2048, luck() * 1024, 2 + luck() * 4, 10 + luck() * 50);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; this.map.needsUpdate = true;
  }
}
