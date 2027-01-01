// Minimal PNG writer (8 bits) and reader (8 bits, or 16 when asked) for fixtures, capture checks and the optimizer. Not a general decoder.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function encodePng(width, height, channels, pixels) {
  const raw = Buffer.alloc((width * channels + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(pixels.buffer, pixels.byteOffset + y * width * channels, width * channels).copy(raw, y * (width * channels + 1) + 1);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = { 1: 0, 3: 2, 4: 6 }[channels];
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** With `deep`, 16-bit images are read too; their pixels are pairs of bytes, the high one first. */
export function decodePng(bytes, { deep = false } = {}) {
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('Not a PNG');
  let at = 8, header, ended = false; const parts = [];
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at), type = bytes.toString('latin1', at + 4, at + 8), data = bytes.subarray(at + 8, at + 8 + length);
    if (data.length !== length || bytes.readUInt32BE(at + 8 + length) !== crc32(bytes.subarray(at + 4, at + 8 + length))) throw new Error(`Corrupt PNG chunk ${type}`);
    if (type === 'IHDR') header = data; else if (type === 'IDAT') parts.push(data); else if (type === 'IEND') ended = true;
    at += length + 12;
  }
  const channels = { 0: 1, 2: 3, 6: 4 }[header?.[9]];
  const depth = header?.[8];
  if (!ended || !channels || !(depth === 8 || (deep && depth === 16)) || header[12] !== 0) throw new Error('Unsupported or truncated PNG');
  const width = header.readUInt32BE(0), height = header.readUInt32BE(4), step = channels * depth / 8, stride = width * step, raw = inflateSync(Buffer.concat(parts));
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= step ? pixels[y * stride + x - step] : 0, b = y ? pixels[(y - 1) * stride + x] : 0, c = x >= step && y ? pixels[(y - 1) * stride + x - step] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predicted = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      pixels[y * stride + x] = raw[y * (stride + 1) + 1 + x] + predicted;
    }
  }
  return { width, height, channels, pixels, ...(deep ? { depth } : {}) };
}

/** Cheap proof that a capture shows something: distinct colours and luminance spread. */
export function pixelStatistics({ width, height, channels, pixels }) {
  const colours = new Set(); let sum = 0, squares = 0, n = 0;
  for (let i = 0; i < width * height; i += 7) {
    const o = i * channels, l = 0.2126 * pixels[o] + 0.7152 * pixels[o + 1] + 0.0722 * pixels[o + 2];
    colours.add(pixels[o] << 16 | pixels[o + 1] << 8 | pixels[o + 2]); sum += l; squares += l * l; n++;
  }
  const mean = sum / n;
  return { distinctColours: colours.size, meanLuma: Math.round(mean * 10) / 10, lumaDeviation: Math.round(Math.sqrt(squares / n - mean * mean) * 10) / 10 };
}
