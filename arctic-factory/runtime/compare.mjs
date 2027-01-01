// Compares the pictures of two runs of scenes/review_landscape.py and points at places that may be wrong.
// Usage: node compare.mjs --out DIR   DIR/review.json names the pictures and the earlier run. Adds to it, and writes sheet.png and sheet.html.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './tools/browser.mjs';
import { compareInputs, mayComparePixels } from './review-match.mjs';
import { decodePng, encodePng } from './tools/png.mjs';

const COLUMNS = 16, ROWS = 9, GAIN = 4;
const round = (v, digits = 2) => Number(v.toFixed(digits));

/** Share of points that changed visibly, the mean difference in steps of 255, the field that changed most, and a picture of it. */
export function difference(a, b) {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`sizes differ: ${a.width}x${a.height} and ${b.width}x${b.height}`);
  const { width, height } = a, pixels = new Uint8Array(width * height * 3), fields = new Float64Array(COLUMNS * ROWS); let sum = 0, changed = 0, most = 0;
  for (let i = 0; i < width * height; i++) {
    let top = 0;
    for (let c = 0; c < 3; c++) { const d = Math.abs(a.pixels[i * a.channels + c] - b.pixels[i * b.channels + c]); pixels[i * 3 + c] = Math.min(255, d * GAIN); sum += d; top = Math.max(top, d); }
    if (top > 8) changed++;
    fields[fieldOf(i % width, Math.floor(i / width), width, height)] += top;
  }
  for (let f = 1; f < fields.length; f++) if (fields[f] > fields[most]) most = f;
  return { mean: round(sum / (width * height * 3)), changedShare: round(changed / (width * height), 4), most: sum ? box(most) : null, picture: { width, height, pixels } };
}

const fieldOf = (x, y, width, height) => Math.floor(y * ROWS / height) * COLUMNS + Math.floor(x * COLUMNS / width);
/** Left, top, width and height as shares of the picture. */
const box = f => [f % COLUMNS / COLUMNS, Math.floor(f / COLUMNS) / ROWS, 1 / COLUMNS, 1 / ROWS];

/**
 * Places that may be wrong: `blown` and `crushed` (no detail left at the ends of the scale), `flat` (nothing to see close to the camera,
 * taken as the lowest third of the picture) and `repeats` (the same pattern again at a fixed distance). Calm water, a clear sky and real rows of things are found too.
 */
export function suspects({ width, height, channels, pixels }) {
  const n = new Float64Array(COLUMNS * ROWS), blown = new Float64Array(n.length), crushed = new Float64Array(n.length), rough = new Float64Array(n.length), luma = new Float32Array(width * height);
  for (let i = 0; i < luma.length; i++) { const o = i * channels; luma[i] = 0.2126 * pixels[o] + 0.7152 * pixels[o + 1] + 0.0722 * pixels[o + 2]; }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, o = i * channels, f = fieldOf(x, y, width, height), low = Math.min(pixels[o], pixels[o + 1], pixels[o + 2]), high = Math.max(pixels[o], pixels[o + 1], pixels[o + 2]);
    n[f]++; if (low >= 250) blown[f]++; if (high <= 6) crushed[f]++;
    rough[f] += Math.abs(luma[i] - (luma[y * width + Math.max(x - 2, 0)] + luma[y * width + Math.min(x + 2, width - 1)] + luma[Math.max(y - 2, 0) * width + x] + luma[Math.min(y + 2, height - 1) * width + x]) / 4);
  }
  const found = [], sum = v => v.reduce((a, c) => a + c, 0);
  for (let f = 0; f < n.length; f++) {
    if (blown[f] > n[f] / 2) found.push({ kind: 'blown', box: box(f), strength: round(blown[f] / n[f]) });
    else if (crushed[f] > n[f] / 2) found.push({ kind: 'crushed', box: box(f), strength: round(crushed[f] / n[f]) });
    else if (f >= COLUMNS * ROWS * 2 / 3 && rough[f] / n[f] < 0.6) found.push({ kind: 'flat', box: box(f), strength: round(1 - rough[f] / n[f]) });
  }
  return { blownShare: round(sum(blown) / luma.length, 4), crushedShare: round(sum(crushed) / luma.length, 4), suspects: [...found, ...repeats(luma, width, height)] };
}

/** Windows that look like themselves, shifted, with something else in between. Works on about 640 points across, whatever the size. */
function repeats(luma, width, height) {
  const by = Math.max(1, Math.round(width / 640)), w = Math.floor(width / by), h = Math.floor(height / by), small = new Float32Array(w * h), SIDE = 128, REACH = 52, found = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) s += luma[(y * by + j) * width + x * by + i]; small[y * w + x] = s / by / by; }
  const fine = withoutLarge(small, w, h, 12);
  for (let top = 0; top + SIDE <= h; top += SIDE / 2) for (let left = 0; left + SIDE <= w; left += SIDE / 2) {
    const like = (dx, dy) => {                                  // correlation of the window with itself, shifted
      let ab = 0, aa = 0, bb = 0;
      for (let y = Math.max(0, -dy); y < SIDE - Math.max(0, dy); y += 2) for (let x = Math.max(0, -dx); x < SIDE - Math.max(0, dx); x += 2) {
        const a = fine[(top + y) * w + left + x], b = fine[(top + y + dy) * w + left + x + dx]; ab += a * b; aa += a * a; bb += b * b;
      }
      return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
    };
    // A pattern fills its window. The edge of a mountain against the sky does not, and is like itself wherever it is shifted along.
    const parts = new Float64Array(16); for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) parts[(y >> 5) * 4 + (x >> 5)] += fine[(top + y) * w + left + x] ** 2 / 1024;
    const energy = parts.reduce((a, c) => a + c, 0) / 16; if (energy < 2 || parts.filter(v => v > energy / 5).length < 13) continue;
    let best = 0, at = null;
    for (let dy = 0; dy <= REACH; dy += 2) for (let dx = -REACH; dx <= REACH; dx += 2) if (dx * dx + dy * dy >= 100 && (dy || dx > 0)) { const c = like(dx, dy); if (c > best) { best = c; at = [dx, dy]; } }
    if (best < 0.35) continue;
    for (let dy = at[1] - 1; dy <= at[1] + 1; dy++) for (let dx = at[0] - 1; dx <= at[0] + 1; dx++) { const c = like(dx, dy); if (c > best) { best = c; at = [dx, dy]; } }
    let between = 1; for (let t = 0.25; t < 0.8; t += 0.125) between = Math.min(between, like(Math.round(at[0] * t), Math.round(at[1] * t)));
    if (best > 0.4 && best - between > 0.3) found.push({ kind: 'repeats', box: [left / w, top / h, SIDE / w, SIDE / h], strength: round(best), every: at.map(v => v * by) });
  }
  return found;
}

/** What is left of a picture without its mean over a square of 2r + 1 points. */
function withoutLarge(v, w, h, r) {
  const total = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += v[y * w + x]; total[(y + 1) * (w + 1) + x + 1] = total[y * (w + 1) + x + 1] + row; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    out[y * w + x] = v[y * w + x] - (total[y1 * (w + 1) + x1] - total[y0 * (w + 1) + x1] - total[y1 * (w + 1) + x0] + total[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}

const COLOURS = { blown: '#ff3b30', crushed: '#af52de', flat: '#ffcc00', repeats: '#00c7ff' }, NAMES = { cycles: 'Cycles', webgpu: 'software WebGPU' };
const text = v => String(v).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

function sheet(review, earlier) {
  const boxes = list => `<svg viewBox="0 0 1 1" preserveAspectRatio="none">${list.map(({ kind, box: [x, y, w, h] }) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" stroke="${COLOURS[kind]}"/>`).join('')}</svg>`;
  const figure = (title, src, marks = []) => `<figure><figcaption>${title}</figcaption>${src ? `<a href="${text(src)}"><img src="${text(src)}">${boxes(marks)}</a>` : '<p>no earlier picture</p>'}</figure>`;
  const rows = review.pictures.map(p => {
    const d = p.difference, kinds = Object.entries(Object.groupBy(p.suspects, s => s.kind)).map(([kind, list]) => `<b style="color:${COLOURS[kind]}">${kind} ${list.length}</b>`);
    return `<section><h2>${text(p.case.replace(':', ', '))}, ${NAMES[p.renderer]}</h2><p>${d ? `${round(d.changedShare * 100, 1)}% of the points changed, mean difference ${d.mean} of 255` : ''} ${kinds.join(' ')}${p.comparisonInputs ? ` — ${text(p.comparisonInputs)}` : ''}</p>
<div>${review.before ? figure('Before', p.before) : ''}${figure('After', p.image, p.suspects)}${review.before ? figure(`Difference, ${GAIN} times`, d?.picture) : ''}</div></section>`;
  });
  return `<!DOCTYPE html><meta charset="utf-8"><title>${text(review.scene)}</title><style>
body{font:14px sans-serif;background:#1b1d20;color:#e8e8e8;margin:16px;width:${review.before ? 1560 : 660}px}h1{font-size:20px}h2{font-size:16px;margin:18px 0 2px}p{margin:2px 0 6px}
div{display:flex;gap:10px}figure{margin:0;flex:1}figcaption{color:#aaa}a{position:relative;display:block}img{width:100%;display:block}svg{position:absolute;inset:0;width:100%;height:100%}rect{fill:none;stroke-width:1.5px;vector-effect:non-scaling-stroke}</style>
<h1>${text(review.scene)} at ${review.commit.slice(0, 8)}${earlier ? `, compared with ${earlier.commit.slice(0, 8)}` : ''}</h1>
<p>Marks are hints from simple measures: ${Object.entries({ blown: 'no detail in the light', crushed: 'no detail in the dark', flat: 'nothing to see close by', repeats: 'a pattern that comes back' }).map(([k, v]) => `<b style="color:${COLOURS[k]}">${k}</b> ${v}`).join(', ')}.</p>${rows.join('')}`;
}

export async function compare(out) {
  const file = join(out, 'review.json'), review = JSON.parse(await readFile(file)), earlier = review.before && JSON.parse(await readFile(join(review.before, 'review.json')));
  await mkdir(join(out, 'difference'), { recursive: true });
  for (const p of review.pictures) {
    const after = decodePng(await readFile(join(out, p.image))), old = earlier?.pictures.find(q => q.renderer === p.renderer && q.case === p.case);
    Object.assign(p, suspects(after));
    p.comparisonInputs = compareInputs(review, earlier, p, old);
    delete p.before; delete p.difference;
    if (!mayComparePixels(p.comparisonInputs)) continue;
    const source = join(review.before, old.image), { picture, ...numbers } = difference(decodePng(await readFile(source)), after), name = join('difference', p.image.replace('/', '--'));
    await writeFile(join(out, name), encodePng(picture.width, picture.height, 3, picture.pixels));
    p.before = relative(out, source); p.difference = { ...numbers, picture: name };
  }
  await writeFile(file, JSON.stringify(review, null, 2) + '\n');
  await writeFile(join(out, 'sheet.html'), sheet(review, earlier));
  const browser = await launch('webgl2');
  try {
    const page = await browser.newPage({ viewport: { width: review.before ? 1592 : 692, height: 400 } });
    await page.goto(pathToFileURL(join(out, 'sheet.html')).href, { waitUntil: 'load' });
    await page.screenshot({ path: join(out, 'sheet.png'), fullPage: true });
  } finally { await browser.close(); }
  return review;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const at = process.argv.indexOf('--out'), out = at > 0 && process.argv[at + 1];
  if (!out || !existsSync(join(out, 'review.json'))) { console.error('--out must name a directory with review.json'); process.exit(2); }
  for (const p of (await compare(resolve(out))).pictures) console.log(`${p.renderer} ${p.case}: ${p.difference ? `${round(p.difference.changedShare * 100, 1)}% changed, mean ${p.difference.mean}` : 'nothing to compare with'}; ${p.suspects.length} marks`);
}
