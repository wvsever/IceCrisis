/**
 * The pictures of the trees, made in code when a wood is first planted: the leaves (boughs, tufts, twigs, bark and snow), and from those each whole tree as it looks from the side, for far away.
 * They hold no colours: R how light a place is, G how much snow lies there, B how much is wood, A what is there at all. So each tree can have its own green and its own load of snow.
 * The smaller pictures of each keep as much of a tree as the large one; otherwise woods get thin and dark with distance.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, type BufferGeometry } from 'three';
import { chance, TILES } from './tree-shapes.ts';

export interface Picture { readonly data: Uint8Array<ArrayBuffer>; readonly width: number; readonly height: number }
/** A point with at least this much counts as there. */ export const EDGE = 128;

/** Half as large each time. Within each tile, so many across and down, as large a share stays over `EDGE` as in the first; and what is not there takes the colour of what is beside it, so no dark rim shows. Of the `fine` ones, twigs thinner than a point, the share is kept as it is: they get fainter and not thicker. */
export function smaller(first: Picture, across: number, down: number, fine: (tile: number) => boolean = () => false): Picture[] {
  const all = [first], share = (p: Picture, i: number, j: number, by: number) => { const w = p.width / across, h = p.height / down; let n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.min(255, p.data[((j * h + y) * p.width + i * w + x) * 4 + 3]! * by) >= EDGE) n++; return n / (w * h); };
  const whole = Array.from({ length: across * down }, (_, n) => share(first, n % across, Math.floor(n / across), 1)); let raw = first;
  while (raw.width / across > 2 && raw.height / down > 2) {
    const w = raw.width / 2, h = raw.height / 2, data = new Uint8Array(w * h * 4), from = raw.data, W = raw.width;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const n = (y * 2 * W + x * 2) * 4, four = [n, n + 4, n + W * 4, n + W * 4 + 4]; let a = 0, r = 0, g = 0, b = 0; for (const k of four) { const v = from[k + 3]!; a += v; r += from[k]! * v; g += from[k + 1]! * v; b += from[k + 2]! * v; } const to = (y * w + x) * 4; if (a) { data[to] = r / a; data[to + 1] = g / a; data[to + 2] = b / a; } data[to + 3] = a / 4; }
    raw = { data, width: w, height: h }; const own = { data: data.slice(), width: w, height: h };
    for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) { if (fine(j * across + i)) continue; let low = 0.25, high = 8; for (let k = 0; k < 9; k++) { const by = Math.sqrt(low * high); if (share(raw, i, j, by) < whole[j * across + i]!) low = by; else high = by; } const tw = w / across, th = h / down; for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const n = ((j * th + y) * w + i * tw + x) * 4 + 3; own.data[n] = Math.min(255, own.data[n]! * high); } }
    all.push(own);
  }
  for (let n = all.length - 2; n >= 0; n--) { const p = all[n]!, q = all[n + 1]!; for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) { const to = (y * p.width + x) * 4; if (p.data[to + 3]) continue; const k = ((y >> 1) * q.width + (x >> 1)) * 4; p.data[to] = q.data[k]!; p.data[to + 1] = q.data[k + 1]!; p.data[to + 2] = q.data[k + 2]!; } }
  return all;
}
/** For the graphics card. */
export function textureOf(all: readonly Picture[]): DataTexture { const [{ data, width, height }] = all as [Picture], t = new DataTexture(data, width, height, RGBAFormat); t.mipmaps = all.map((p) => ({ data: p.data, width: p.width, height: p.height })) as unknown as typeof t.mipmaps; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = false; t.anisotropy = 8; t.needsUpdate = true; return t; }

/** Draws the leaves. Needs the canvas of a page. */
export function leaves(): Picture {
  const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true })!; x.lineCap = 'round'; let n = 0; const some = () => chance(n++, 21);
  const line = (x0: number, y0: number, x1: number, y1: number, wide: number, light: number, wood = 0) => { x.strokeStyle = `rgb(${light * 255},0,${wood * 255})`; x.lineWidth = wide; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
  /** Snow: a lump, lighter above; G tells how soon it lies there when more falls. */
  const lump = (px: number, py: number, a: number, r: number, flat: number, soon: number) => { x.fillStyle = `rgb(${(0.74 + some() * 0.26) * 255},${soon * 255},0)`; x.beginPath(); x.ellipse(px, py, r, r * flat, a, 0, 7); x.fill(); };
  const into = (tile: readonly [number, number, number, number], draw: (w: number, h: number) => void) => { x.save(); x.beginPath(); x.rect(tile[0] * W, tile[1] * H, tile[2] * W, tile[3] * H); x.clip(); x.translate(tile[0] * W, tile[1] * H); draw(tile[2] * W, tile[3] * H); x.restore(); };
  /** A twig with needles to both sides, darker by its stem and light at the tips. */
  const twig = (x0: number, y0: number, a: number, long: number, needle: number, snow: number) => {
    const dx = Math.cos(a), dy = Math.sin(a), own = 0.75 + some() * 0.4; for (let d = 0; d < long; d += 3.6) for (const side of [-1, 1]) { const q = a + side * (0.5 + some() * 0.5), l = needle * (1 - (d / long) * 0.4) * (0.7 + some() * 0.5), px = x0 + dx * d, py = y0 + dy * d; line(px, py, px + Math.cos(q) * l, py + Math.sin(q) * l, 1.7, (0.22 + 0.42 * (d / long) + some() * 0.3) * own); }
    line(x0, y0, x0 + dx * long, y0 + dy * long, 2, 0.35, 0.8); /* In patches, with bare needles between them. */ let soon = 0; for (let d = long * 0.05; d < long * 0.97; d += 5) { if (some() < 0.09) soon = 0; if (!soon && some() < snow * 0.3) soon = 0.25 + some() * 0.75; if (soon) lump(x0 + dx * d + (some() - 0.5) * 6, y0 + dy * d + (some() - 0.5) * 6, a, (9 + some() * 9) * (1 - (d / long) * 0.45), 0.72, soon); }
  };
  // Two boughs from above: a stem with side twigs that have twigs again, uneven on purpose.
  TILES.bough.forEach((tile, kind) => into(tile, (w, h) => {
    const mid = w / 2; let side = 1; for (let y = h * 0.97; y > h * 0.1; y -= 11 + some() * 8) { side = -side; const part = 1 - y / h, long = w * (kind ? 0.44 : 0.48) * Math.sin(Math.min(1, (part + 0.12) * 1.5) * 1.57) * (1 - part ** 2.6) * (0.55 + some() * 0.55), a = -1.57 + side * (0.72 + some() * 0.42), px = mid + Math.sin(y * 0.012) * 9; if (some() < 0.06) continue; twig(px, y, a, Math.max(18, long), 14, kind ? 0.5 : 0.72); for (const o of [0.35, 0.62]) if (long > 70) twig(px + Math.cos(a) * long * o, y + Math.sin(a) * long * o, a + (some() < 0.5 ? -1 : 1) * (0.5 + some() * 0.3), long * (0.32 + some() * 0.15), 12, kind ? 0.4 : 0.6); }
    for (let y = h; y > h * 0.08; y -= 40) twig(mid + Math.sin(y * 0.012) * 9, y, -1.57 + (some() - 0.5) * 0.1, 52, 14, kind ? 0.5 : 0.85);
  }));
  // Twigs that hang, from the side: the foot of the tile is where they end.
  into(TILES.curtain[0], (w, h) => { for (let px = 5; px < w - 3; px += 6 + some() * 9) { const long = h * (0.3 + 0.68 * some() ** 1.1) * (0.55 + 0.45 * Math.sin((px / w) * 3.1)), a = 1.57 + (some() - 0.5) * 0.5; twig(px, 2, a, long, 11, 0.13); } for (let px = 0; px < w; px += 7) lump(px, 4 + some() * 4, 0, 8 + some() * 5, 0.6, 0.5 + some() * 0.5); });
  // Snow with a ragged rim.
  into(TILES.cushion[0], (w, h) => { for (let k = 0; k < 460; k++) { const a = some() * 6.283, r = Math.sqrt(some()) * (0.72 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 7)); lump(w / 2 + Math.cos(a) * r * w * 0.47, h / 2 + Math.sin(a) * r * h * 0.47, some() * 3, 12 + some() * 15, 0.8, 1); } });
  into(TILES.mass[0], (w, h) => { x.fillStyle = 'rgb(70,0,0)'; x.fillRect(0, 0, w, h); for (let k = 0; k < 2600; k++) { const px = some() * w, py = some() * h, a = 1.57 + (some() - 0.5) * 1.6, l = 8 + some() * 14; line(px, py, px + Math.cos(a) * l, py + Math.sin(a) * l, 1.8, 0.1 + some() * 0.7, some() < 0.15 ? 0.7 : 0); } });
  // Bark: dark and scaly; and white with dark scars that lie across it, dark at the foot.
  into(TILES.bark[0], (w, h) => { x.fillStyle = 'rgb(105,0,255)'; x.fillRect(0, 0, w, h); for (let k = 0; k < 900; k++) { const v = 0.2 + some() * 0.55; x.fillStyle = `rgb(${v * 255},0,255)`; x.fillRect(some() * w, some() * h, 4 + some() * 12, 3 + some() * 9); } for (let k = 0; k < 130; k++) { const px = some() * w, py = some() * h; line(px, py, px + (some() - 0.5) * 8, py + 10 + some() * 22, 1.6, 0.1, 1); } });
  into(TILES.pale[0], (w, h) => { x.fillStyle = 'rgb(205,0,255)'; x.fillRect(0, 0, w, h); for (let k = 0; k < 240; k++) { const v = 0.68 + some() * 0.25; x.fillStyle = `rgb(${v * 255},0,255)`; x.fillRect(some() * w, some() * h, 20 + some() * 40, 2 + some() * 8); } for (let k = 0; k < 75; k++) { const py = some() * h, dark = 0.12 + some() * 0.25; line(some() * w, py, some() * w * 0.4 + w * 0.3, py + (some() - 0.5) * 3, 1 + some() * 2.5, dark, 1); } for (let k = 0; k < 260; k++) { const py = h - some() ** 2 * h * 0.3; x.fillStyle = `rgba(${40 + some() * 40},0,255,0.7)`; x.fillRect(some() * w, py, 8 + some() * 16, 4 + some() * 9); } });
  // Tufts of a pine: long needles to all sides from a few buds.
  TILES.tuft.forEach((tile) => into(tile, (w, h) => { for (let k = 0; k < 17; k++) { const a = some() * 6.283, r = k ? Math.sqrt(some()) * w * 0.27 : 0, px = w / 2 + Math.cos(a) * r, py = h / 2 + Math.sin(a) * r, own = 0.75 + some() * 0.4; for (let m = 0; m < 105; m++) { const q = some() * 6.283, l = w * (0.11 + 0.075 * some()); line(px + Math.cos(q) * 5, py + Math.sin(q) * 5, px + Math.cos(q + 0.06) * l, py + Math.sin(q + 0.06) * l, 2, (0.25 + some() * 0.6) * own); } for (let m = 0; m < 9; m++) lump(px + (some() - 0.5) * w * 0.14, py + (some() - 0.5) * w * 0.14, some() * 3, 10 + some() * 14, 0.75, 0.25 + some() * 0.75); } }));
  // Fans of birch twigs: fork after fork, with rime and a little snow in the forks.
  TILES.twigs.forEach((tile) => into(tile, (w, h) => {
    const grow = (px: number, py: number, a: number, long: number, wide: number, deep: number) => { let qx = px, qy = py, q = a; const steps = 4; for (let k = 0; k < steps; k++) { q += (some() - 0.5) * 0.42; const nx = qx + (Math.cos(q) * long) / steps, ny = qy + (Math.sin(q) * long) / steps; line(qx, qy, nx, ny, wide * (1 - (k / steps) * 0.3), 0.3 + some() * 0.25, 1); if (some() < 0.5) line(qx, qy - wide * 0.45, nx, ny - wide * 0.45, wide * 0.55, 0.85, 0.4); qx = nx; qy = ny; if (deep < 4) for (const side of some() < 0.55 ? [-1, 1] : [some() < 0.5 ? -1 : 1]) grow(qx, qy, q + side * (0.35 + some() * 0.45), long * (0.42 + some() * 0.22), Math.max(1.7, wide * 0.62), deep + 1); } };
    grow(w / 2, h * 0.99, -1.57, h * 0.66, 5.5, 1); grow(w / 2, h * 0.9, -1.1, h * 0.5, 4, 2); grow(w / 2, h * 0.9, -2.05, h * 0.5, 4, 2);
  }));
  const { data } = x.getImageData(0, 0, W, H); return { data: new Uint8Array(data.buffer.slice(0) as ArrayBuffer), width: W, height: H };
}

/** Whole trees side by side: so many in a row and rows, and what each shows: so many heights of a tree from its left to its right, from just under its foot to just over its top. */
export const WHOLE = { across: 8, down: 2, wide: 1.2, low: -0.01, high: 1.17, px: 256, py: 512 } as const;
/** Each shape as it looks from the side and a little from above, painted point by point from the same triangles and leaves. Pure. */
export function whole(shapes: readonly BufferGeometry[], from: Picture): Picture {
  const { across, down, wide, low, high, px, py } = WHOLE, W = across * px, H = down * py, out = new Uint8Array(W * H * 4), sw = px * 2, sh = py * 2, look = { c: Math.cos(0.12), s: Math.sin(0.12) };
  shapes.forEach((g, n) => {
    const at = g.attributes.position!.array, uv = g.attributes.uv!.array, kind = g.attributes.kind!.array, deep = new Float32Array(sw * sh).fill(-1e9), paint = new Uint8Array(sw * sh * 4);
    // To the right, up, and towards the eye.
    const see = (k: number) => { const x = at[k * 3]!, y = at[k * 3 + 1]!, z = at[k * 3 + 2]!; return [(x / wide + 0.5) * sw, (1 - (y - low) / (high - low)) * sh, z * look.c + y * look.s] as const; };
    for (let k = 0; k < at.length / 3; k += 3) {
      const a = see(k), b = see(k + 1), c = see(k + 2), area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-6) continue;
      const A = [0, 1, 2].map((m) => [at[(k + m) * 3]!, at[(k + m) * 3 + 1]!, at[(k + m) * 3 + 2]!] as const), e = [0, 1, 2].map((m) => A[1]![m]! - A[0]![m]!), f = [0, 1, 2].map((m) => A[2]![m]! - A[0]![m]!), face = (e[2]! * f[0]! - e[0]! * f[2]!) * look.s + (e[0]! * f[1]! - e[1]! * f[0]!) * look.c > 0, up = kind[k * 4 + 2]! > 0.5;
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(sh - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(sw - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x++) {
        const X = x + 0.5, Y = y + 0.5, v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / area, w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / area, u = 1 - v - w; if (u < 0 || v < 0 || w < 0) continue;
        const d = a[2] * u + b[2] * v + c[2] * w, to = y * sw + x; if (d <= deep[to]!) continue; const mix = (arr: ArrayLike<number>, size: number, m: number) => arr[k * size + m]! * u + arr[(k + 1) * size + m]! * v + arr[(k + 2) * size + m]! * w;
        const tx = Math.min(from.width - 1, Math.floor(mix(uv, 2, 0) * from.width)), ty = Math.min(from.height - 1, Math.floor(mix(uv, 2, 1) * from.height)), q = (ty * from.width + tx) * 4; if (from.data[q + 3]! < EDGE) continue;
        const light = mix(kind, 4, 0), lit = 0.35 + 0.65 * light; deep[to] = d; paint[to * 4] = from.data[q]! * lit; paint[to * 4 + 1] = up && !face ? 0 : from.data[q + 1]! * lit; paint[to * 4 + 2] = from.data[q + 2]!; paint[to * 4 + 3] = 255;
      }
    }
    for (let y = 0; y < py; y++) for (let x = 0; x < px; x++) { let r = 0, gr = 0, b = 0, a = 0; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { const q = ((y * 2 + j) * sw + x * 2 + i) * 4; if (!paint[q + 3]) continue; r += paint[q]!; gr += paint[q + 1]!; b += paint[q + 2]!; a++; } const to = ((Math.floor(n / across) * py + y) * W + (n % across) * px + x) * 4; if (a) { out[to] = r / a; out[to + 1] = gr / a; out[to + 2] = b / a; } out[to + 3] = (a * 255) / 4; }
  });
  return { data: out, width: W, height: H };
}
