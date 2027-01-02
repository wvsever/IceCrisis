/**
 * The pictures of the trees, made in code when a wood is first planted: the leaves (boughs, tufts, twigs, bark and snow), and from those each whole tree as it looks from the side, for far away.
 * They hold no colours: R how light a place is, G how much snow lies there, B how much is wood, A what is there at all. So each tree can have its own green and its own load of snow.
 * The smaller pictures of each keep as much of a tree as the large one; otherwise woods get thin and dark with distance.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, type BufferGeometry } from 'three';
import { rolling } from '../../../../arctic-engine/core/rolling.ts';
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
    for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) { if (fine(j * across + i) || whole[j * across + i]! > 0.999) continue; let low = 0.25, high = 8; for (let k = 0; k < 9; k++) { const by = Math.sqrt(low * high); if (share(raw, i, j, by) < whole[j * across + i]!) low = by; else high = by; } const tw = w / across, th = h / down; for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const n = ((j * th + y) * w + i * tw + x) * 4 + 3; /* What is well inside stays whole, or one looks through it from afar. */ own.data[n] = Math.min(255, Math.max(0, EDGE + 0.5 + (own.data[n]! * high - EDGE) * 2)); } }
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
  const lump = (px: number, py: number, a: number, r: number, flat: number, soon: number, light = 0.74 + some() * 0.26) => { x.fillStyle = `rgb(${light * 255},${soon * 255},0)`; x.beginPath(); x.ellipse(px, py, r, r * flat, a, 0, 7); x.fill(); };
  const into = (tile: readonly [number, number, number, number], draw: (w: number, h: number) => void) => { x.save(); x.beginPath(); x.rect(tile[0] * W, tile[1] * H, tile[2] * W, tile[3] * H); x.clip(); x.translate(tile[0] * W, tile[1] * H); draw(tile[2] * W, tile[3] * H); x.restore(); };
  /** A twig with needles to both sides, darker by its stem and light at the tips. Snow lies along it in one piece, here deep and there thin or gone. */
  const twig = (x0: number, y0: number, a: number, long: number, needle: number, snow: number, step = 3) => {
    const dx = Math.cos(a), dy = Math.sin(a), own = 0.75 + some() * 0.4, salt = n++; for (let d = 0; d < long; d += step) for (const side of [-1, 1]) { const q = a + side * (0.5 + some() * 0.5), l = needle * (1 - (d / long) * 0.4) * (0.7 + some() * 0.5), px = x0 + dx * d, py = y0 + dy * d; line(px, py, px + Math.cos(q) * l, py + Math.sin(q) * l, 1.5, (0.22 + 0.42 * (d / long) + some() * 0.3) * own); }
    line(x0, y0, x0 + dx * long, y0 + dy * long, 2, 0.35, 0.8); if (!snow) return; x.globalCompositeOperation = 'lighten';
    for (let d = long * 0.04; d < long * 0.96; d += 3.5) { const much = (rolling(d * 0.022, salt * 3.7, 7) - 0.5) * 1.9 + snow; if (much < 0.12) continue; const soon = Math.min(1, much), r = needle * (0.34 + 0.42 * soon) * (1 - (d / long) * 0.4), px = x0 + dx * d + (some() - 0.5) * 3, py = y0 + dy * d + (some() - 0.5) * 3; lump(px, py, a, r * 1.25, 0.9, soon * 0.55, 0); lump(px, py, a, r * 0.85, 0.85, soon, 0.8 + 0.18 * some()); } x.globalCompositeOperation = 'source-over';
  };
  // Two boughs from above, like the head of a spear: a stem with side twigs that have twigs again, with air between them.
  TILES.bough.forEach((tile, kind) => into(tile, (w, h) => {
    const mid = w / 2, stem = (y: number) => mid + Math.sin(y * 0.012 + kind) * 10; let side = 1; for (let y = h * 0.98; y > h * 0.07; y -= 7 + some() * 7) { side = -side; const part = 1 - y / h, long = w * 0.52 * Math.min(1, 0.35 + part * 2.6) * (1 - part ** 2.3) * (0.5 + some() * 0.6), a = -1.57 + side * (0.62 + some() * 0.4), px = stem(y); if (some() < 0.08) continue; const own = (kind ? 0.42 : 0.6) + (some() - 0.5) * 0.3;
      twig(px, y, a, Math.max(16, long), 11, own); for (const [o, turn] of [[0.3, 1], [0.48, -1], [0.66, 1]] as const) if (long > 60) twig(px + Math.cos(a) * long * o, y + Math.sin(a) * long * o, a + side * turn * (0.5 + some() * 0.3), long * (1 - o) * (0.45 + some() * 0.25), 9.5, own - 0.1); }
    for (let y = h; y > h * 0.06; y -= 40) twig(stem(y), y, -1.57 + (some() - 0.5) * 0.1, 50, 11, kind ? 0.55 : 0.75);
  }));
  // A twig by itself, as it leaves a bough or hangs from it: from the foot of the tile to its end, with smaller ones to both sides. Only its first part, where it is less steep, bears snow.
  TILES.sprig.forEach((tile, kind) => into(tile, (w, h) => {
    const mid = w / 2, way = (v: number) => mid + Math.sin(v * 4 + kind * 2.5) * w * 0.07; let side = kind ? 1 : -1;
    for (let v = 0.03; v < 0.9; v += 0.014 + some() * 0.022) { side = -side; const long = h * 0.32 * Math.min(1, 0.6 + v * 2) * (1 - v ** 2.2) * (0.55 + some() * 0.6); twig(way(v), h * (1 - v), -1.57 + side * (0.3 + some() * 0.5), Math.max(24, long), 12, 0.3 - 0.5 * v, 2.6); }
    for (let v = 0; v < 0.9; v += 0.09) twig(way(v), h * (1 - v), Math.atan2(-h * 0.1, way(v + 0.1) - way(v)), h * 0.11, 12, 0.36 - 0.5 * v, 2.6);
  }));
  // Old twigs that hang, with holes between them and no straight rim anywhere.
  into(TILES.mass[0], (w, h) => { for (let k = 0; k < 46; k++) { const px = w * (0.14 + 0.72 * some()), top = h * (0.04 + 0.5 * some() * (Math.abs(px / w - 0.5) * 2 + 0.3)), l = h * (0.22 + 0.5 * some()) * (1.1 - Math.abs(px / w - 0.5)); twig(px, top, 1.57 + (some() - 0.5) * 0.9, Math.min(l, h * 0.97 - top), 13, 0, 2.6); } for (let k = 0; k < 12; k++) { const px = some() * w, py = some() * h; line(px, py, px + (some() - 0.5) * 60, py + some() * 70, 2, 0.5, 1); } });
  // Bark: dark and scaly; and white with dark scars that lie across it, dark at the foot.
  into(TILES.bark[0], (w, h) => { x.fillStyle = 'rgb(105,0,255)'; x.fillRect(0, 0, w, h); for (let k = 0; k < 900; k++) { const v = 0.2 + some() * 0.55; x.fillStyle = `rgb(${v * 255},0,255)`; x.fillRect(some() * w, some() * h, 4 + some() * 12, 3 + some() * 9); } for (let k = 0; k < 130; k++) { const px = some() * w, py = some() * h; line(px, py, px + (some() - 0.5) * 8, py + 10 + some() * 22, 1.6, 0.1, 1); } });
  into(TILES.pale[0], (w, h) => { x.fillStyle = 'rgb(205,0,255)'; x.fillRect(0, 0, w, h); for (let k = 0; k < 240; k++) { const v = 0.68 + some() * 0.25; x.fillStyle = `rgb(${v * 255},0,255)`; x.fillRect(some() * w, some() * h, 20 + some() * 40, 2 + some() * 8); } for (let k = 0; k < 42; k++) { const py = some() * h, dark = 0.12 + some() * 0.25; line(some() * w, py, some() * w * 0.4 + w * 0.3, py + (some() - 0.5) * 3, 1 + some() * 2.5, dark, 1); } /* Lichen and old scars, in patches. */ for (let k = 0; k < 9; k++) { const px = some() * w, py = some() * h, wide = 14 + some() * 34; for (let m = 0; m < 34; m++) { const v = 0.1 + some() * 0.22; x.fillStyle = `rgba(${v * 255},0,255,0.9)`; x.fillRect(px + (some() - 0.5) * wide * 1.5, py + (some() + some() - 1) * wide * 0.6, 3 + some() * 12, 2 + some() * 5); } } });
  // Sprays of a pine: a twig that forks, bare at first, and at each end a brush of long thin needles that stand out all around and point forward at its tip, with air between one brush and the next.
  TILES.tuft.forEach((tile, kind) => into(tile, (w, h) => {
    const shoot = (x0: number, y0: number, a: number, long: number) => {
      const own = 0.72 + some() * 0.5, tall = w * 0.095, turn = (some() - 0.5) * 0.6, at = (o: number) => { const q = a + turn * o; return [x0 + Math.cos(q) * long * o, y0 + Math.sin(q) * long * o, q] as const; }, [ex, ey] = at(1); line(x0, y0, ex, ey, 2.6, 0.4, 0.7);
      for (let o = 0.3; o <= 1.01; o += 2.9 / long) for (const side of [-1, 1]) { const [px, py, way] = at(Math.min(1, o)), q = way + side * (1.15 - 0.85 * o ** 3 + (some() - 0.5) * 0.5), l = tall * (0.55 + some() * 0.75), mx = px + Math.cos(q) * l * 0.55, my = py + Math.sin(q) * l * 0.55, v = (0.2 + 0.28 * o + some() * 0.45) * own; line(px, py, mx, my, 1.5, v * 0.75); line(mx, my, mx + Math.cos(q - side * 0.2) * l * 0.45, my + Math.sin(q - side * 0.2) * l * 0.45, 1.15, v * 1.3); }
      // Snow caught between the needles, in one lump or none.
      if (some() < 0.5) { const soon = 0.3 + some() * 0.65; x.globalCompositeOperation = 'lighten'; for (let o = 0.45; o < 0.95; o += 5 / long) { const [px, py, q] = at(o); lump(px + (some() - 0.5) * 5, py + (some() - 0.5) * 5, q, tall * (0.2 + 0.16 * some()), 0.75, soon); } x.globalCompositeOperation = 'source-over'; }
    };
    const fork = (px: number, py: number, a: number, long: number, deep: number) => { const ex = px + Math.cos(a) * long, ey = py + Math.sin(a) * long; line(px, py, ex, ey, 2 + deep * 1.3, 0.42, 1); if (!deep) { shoot(ex, ey, a, w * (0.13 + 0.05 * some())); return; } fork(ex, ey, a + (some() - 0.5) * 0.3, long * 0.62, deep - 1); for (const side of [-1, 1]) fork(ex, ey, a + side * (0.6 + 0.35 * some()), long * (0.5 + 0.2 * some()), deep - 1); };
    fork(w / 2, h, -1.57 + (kind - 0.5) * 0.1, h * 0.24, 2); for (const side of [-1, 1]) fork(w / 2, h * 0.9, -1.57 + side * (0.95 + 0.15 * some()), h * 0.16, 1);
  }));
  // Long twigs of a birch: each forks at a narrow angle, again and again, and gets as thin as a thread. A little snow lies in some of the forks.
  TILES.twigs.forEach((tile, kind) => into(tile, (w, h) => {
    const grow = (px: number, py: number, a: number, long: number, wide: number, deep: number) => { let qx = px, qy = py, q = a, side = some() < 0.5 ? -1 : 1; const steps = 5; for (let k = 0; k < steps; k++) { q += (some() - 0.5) * 0.24 + (-1.57 - q) * 0.05; const nx = qx + (Math.cos(q) * long) / steps, ny = qy + (Math.sin(q) * long) / steps; line(qx, qy, nx, ny, Math.max(1.4, wide * (1 - (k / steps) * 0.45)), 0.3 + some() * 0.4, 1); qx = nx; qy = ny; side = -side; if (deep < 4 && k < steps - 1) { if (wide > 1.8 && some() < 0.12) lump(qx, qy, q, wide * 1.1, 0.6, 0.35 + some() * 0.5); grow(qx, qy, q + side * (0.32 + some() * 0.3), long * (1 - (k + 1) / steps) * (0.6 + some() * 0.3), wide * 0.62, deep + 1); } } };
    grow(w / 2, h * 0.99, -1.57 + (kind - 0.5) * 0.12, h * 0.95, 4, 1); grow(w / 2, h * 0.97, -1.25, h * 0.74, 2.8, 2); grow(w / 2, h * 0.97, -1.92, h * 0.74, 2.8, 2);
  }));
  // A cushion of snow: R is how high it lies, for its tone and its small bumps. It has hollows, a round shoulder, and a ragged rim with needles through it.
  const { data } = x.getImageData(0, 0, W, H), [cx, cy, cw, ch] = TILES.cushion[0].map((v, k) => v * (k % 2 ? H : W)) as [number, number, number, number], waves = (u: number, v: number, by: number, salt: number) => rolling(u * by, v * by, salt);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const u = (i + 0.5) / cw, v = (j + 0.5) / ch, p = u * 2 - 1, q = v * 2 - 1, far = (Math.abs(p) ** 2.3 + Math.abs(q) ** 2.3) ** (1 / 2.3), rim = 0.97 - 0.3 * waves(u, v, 5, 1) - 0.16 * waves(u, v, 17, 2) - 0.1 * waves(u, v, 52, 3), inward = rim - far, to = ((cy + j) * W + cx + i) * 4;
    const high = Math.min(1, Math.max(0, inward) * 3.2) ** 0.55 * (0.62 + 0.3 * waves(u, v, 4, 4) + 0.08 * waves(u, v, 13, 5)); data[to] = 255 * (0.3 + 0.7 * high); data[to + 1] = 255; data[to + 2] = 0; data[to + 3] = Math.min(255, Math.max(0, EDGE + inward * 2200));
  }
  return { data: new Uint8Array(data.buffer.slice(0) as ArrayBuffer), width: W, height: H };
}

/** Whole trees side by side: so many in a row and rows, each shape from so many sides, and what each shows: so many heights of a tree from its left to its right, from just under its foot to just over its top. The sides lie within half a turn; from behind, a tree has the same outline, mirrored. */
export const WHOLE = { across: 8, down: 4, sides: 3, wide: 1.2, low: -0.01, high: 1.17, px: 256, py: 512 } as const;
/** Each shape as it looks from its sides and a little from above, painted point by point from the same triangles and leaves. What is not there stays empty. Pure. */
export function whole(shapes: readonly (BufferGeometry | null)[], from: Picture): Picture {
  const { across, down, sides, wide, low, high, px, py } = WHOLE, W = across * px, H = down * py, out = new Uint8Array(W * H * 4), sw = px * 2, sh = py * 2, look = { c: Math.cos(0.12), s: Math.sin(0.12) };
  shapes.forEach((g, shape) => { for (let side = 0; g && side < sides; side++) {
    const n = shape * sides + side, a0 = (side / sides) * Math.PI, sc = Math.cos(a0), ss = Math.sin(a0), at = g.attributes.position!.array, uv = g.attributes.uv!.array, kind = g.attributes.kind!.array, deep = new Float32Array(sw * sh).fill(-1e9), paint = new Uint8Array(sw * sh * 4);
    // To the right, up, and towards the eye.
    const see = (k: number) => { const x = at[k * 3]! * sc - at[k * 3 + 2]! * ss, y = at[k * 3 + 1]!, z = at[k * 3]! * ss + at[k * 3 + 2]! * sc; return [(x / wide + 0.5) * sw, (1 - (y - low) / (high - low)) * sh, z * look.c + y * look.s] as const; };
    for (let k = 0; k < at.length / 3; k += 3) {
      const a = see(k), b = see(k + 1), c = see(k + 2), area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-6) continue;
      const A = [0, 1, 2].map((m) => { const x = at[(k + m) * 3]!, z = at[(k + m) * 3 + 2]!; return [x * sc - z * ss, at[(k + m) * 3 + 1]!, x * ss + z * sc] as const; }), e = [0, 1, 2].map((m) => A[1]![m]! - A[0]![m]!), f = [0, 1, 2].map((m) => A[2]![m]! - A[0]![m]!), face = (e[2]! * f[0]! - e[0]! * f[2]!) * look.s + (e[0]! * f[1]! - e[1]! * f[0]!) * look.c > 0, up = kind[k * 4 + 2]! > 0.5;
      const u0 = uv[k * 2]!, u1 = uv[k * 2 + 2]!, u2 = uv[k * 2 + 4]!, v0 = uv[k * 2 + 1]!, v1 = uv[k * 2 + 3]!, v2 = uv[k * 2 + 5]!, l0 = kind[k * 4]!, l1 = kind[k * 4 + 4]!, l2 = kind[k * 4 + 8]!, dv = (c[1] - a[1]) / area, dw = -(b[1] - a[1]) / area, left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), right = Math.min(sw - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), last = Math.min(sh - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y <= last; y++) {
        const X = left + 0.5 - a[0], Y = y + 0.5 - a[1]; let v = (X * (c[1] - a[1]) - (c[0] - a[0]) * Y) / area, w = ((b[0] - a[0]) * Y - X * (b[1] - a[1])) / area;
        for (let x = left; x <= right; x++, v += dv, w += dw) {
          const u = 1 - v - w; if (u < 0 || v < 0 || w < 0) continue; const d = a[2] * u + b[2] * v + c[2] * w, to = y * sw + x; if (d <= deep[to]!) continue;
          const q = (Math.min(from.height - 1, Math.floor((v0 * u + v1 * v + v2 * w) * from.height)) * from.width + Math.min(from.width - 1, Math.floor((u0 * u + u1 * v + u2 * w) * from.width))) * 4; if (from.data[q + 3]! < EDGE) continue;
          const lit = 0.35 + 0.65 * (l0 * u + l1 * v + l2 * w); deep[to] = d; paint[to * 4] = from.data[q]! * lit; paint[to * 4 + 1] = up && !face ? 0 : from.data[q + 1]! * lit; paint[to * 4 + 2] = from.data[q + 2]!; paint[to * 4 + 3] = 255;
        }
      }
    }
    for (let y = 0; y < py; y++) for (let x = 0; x < px; x++) { let r = 0, gr = 0, b = 0, a = 0; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { const q = ((y * 2 + j) * sw + x * 2 + i) * 4; if (!paint[q + 3]) continue; r += paint[q]!; gr += paint[q + 1]!; b += paint[q + 2]!; a++; } const to = ((Math.floor(n / across) * py + y) * W + (n % across) * px + x) * 4; if (a) { out[to] = r / a; out[to + 1] = gr / a; out[to + 2] = b / a; } out[to + 3] = (a * 255) / 4; }
  } });
  return { data: out, width: W, height: H };
}
