import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { clamp, lerp, wrapAngle } from '../simulation/math';
import type { Arc, Horizon } from '../world/decoration';
import { DAYLIGHT, type LightProfile } from './light';
import { horizonRadiance } from './sky';
import { snowDetailFade, snowReflectance, terrainReflectance } from './panorama-snow';

/** The land is computed at its true size, 2 to 11 km away, and painted on a cylinder this far from the bear. */
const RADIUS = 1000, REACH = 0.15, NEAR = 1.9, FAR = 11;
/** Brightest colour the texture can hold; at night a smaller range keeps the dark colours apart. */
export const rangeOf = (light: LightProfile) => light.night ? 0.28 : 1.4;

/** Share of the light of land that comes through this many kilometres of air. */
export const clearness = (km: number) => Math.exp(-((km / 15) ** 1.15));
/** Mist lies on the water, so the land rises out of it without a hard line. */
export const risesFromMist = (slope: number) => 1 - 0.6 * Math.exp(-Math.max(slope, 0) / 0.0045);

const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function createNoise(seed: number) {
  const hash = (x: number, y: number) => {
    let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ seed;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const top = hash(i, j) * (1 - a) + hash(i + 1, j) * a, bottom = hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a;
    return top * (1 - b) + bottom * b;
  };
}

/**
 * Geological surface detail is sampled in world kilometres rather than from a folded bearing.
 * The two sides of the horizon therefore have independent rock structures, while a complete
 * revolution closes naturally. The same field is sampled a little towards the light for relief.
 */
export function mountainFaceDetail(noise: (x: number, y: number) => number, x: number, z: number, high: number) {
  const gully = 0.5 * noise(x * 11 + high * 9 + 31, z * 11 + high * 3.2 + 17)
    + 0.5 * noise(x * 11 - high * 9 + 71, z * 11 + high * 3.2 + 37);
  // Oblique bands follow compressed rock beds; narrow outcrops interrupt the snow cover.
  const ledge = noise(x * 17 - high * 9 + 3, z * 17 + high * 24 + 8);
  const grain = noise(x * 58 + 60, z * 58 + high * 74 + 5);
  return { gully, ledge, grain };
}

/** How strongly an arc covers a heading: 1 inside, 0 outside, with a ragged soft edge. */
const within = (arcs: readonly Arc[], heading: number, ragged: number, edge: number) =>
  arcs.reduce((most, { bearing, half }) => Math.max(most, 1 - smooth(half - edge, half + edge, Math.abs(wrapAngle(heading - bearing)) + ragged)), 0);

/**
 * Mountains, a glacier front and headlands around the whole horizon, drawn once at the start.
 * Rays walk outwards over a height field, so nearer ridges hide farther ones and the air between them adds haze.
 */
export function paintHorizon(horizon: Horizon, columns: number, light: LightProfile = DAYLIGHT): DataTexture {
  const { direction: sunAt, color: sunColor } = light.sun, fill = light.night?.fill ?? [1, 1, 1], RANGE = rangeOf(light);
  const rows = 128, tall = columns / 32, data = new Uint8Array(columns * tall * 4);
  const noise = createNoise(horizon.seed), encode = new Uint8Array(4097);
  for (let i = 0; i <= 4096; i++) encode[i] = Math.round(255 * new Color(i / 4096, 0, 0).convertLinearToSRGB().r);
  const distance = Float32Array.from({ length: rows }, (_, k) => NEAR * (FAR / NEAR) ** (k / (rows - 1)));
  const heights = new Float32Array(columns * rows), kinds = new Uint8Array(columns * rows), front = new Float32Array(columns);
  const sun = Math.atan2(sunAt.x, sunAt.z);
  const ridges = (x: number, z: number, octaves: number) => {
    let sum = 0, size = 0.52, weight = 1;
    for (let o = 0; o < octaves; o++) {
      const v = 1 - Math.abs(2 * noise(x, z) - 1), sharp = v * v * weight;
      sum += sharp * size;
      weight = clamp(sharp * 1.9, 0, 1);
      size *= 0.5;
      const turned = x * 1.62 + z * 1.18 + 5.3;
      z = z * 1.62 - x * 1.18 + 9.1;
      x = turned;
    }
    return sum;
  };

  for (let c = 0; c < columns; c++) {
    const heading = ((c + 0.5) / columns) * 2 * Math.PI, sin = Math.sin(heading), cos = Math.cos(heading);
    const wide = noise(sin * 1.7 + 40, cos * 1.7 + 40), rag = (noise(sin * 9 + 80, cos * 9 + 80) - 0.5) * 0.12 + (noise(sin * 60 + 90, cos * 60 + 90) - 0.5) * 0.03;
    const calm = Math.exp(-((wrapAngle(heading - horizon.calm) / 0.34) ** 2));
    // Lower towards the sun and behind the finish.
    const range = (0.42 + 0.74 * smooth(0.2, 0.8, wide)) * (1 - 0.4 * Math.max(0, Math.cos(heading - sun)) ** 2) * (1 - 0.35 * calm);
    const ice = within(horizon.glaciers, heading, rag, 0.03), land = within(horizon.headlands, heading, rag, 0.1);
    const wall = front[c] = 2.15 + 0.7 * noise(sin * 6 + 11, cos * 6 + 11) + 0.10 * noise(sin * 45, cos * 45) + 0.035 * noise(sin * 210, cos * 210);
    for (let k = 0; k < rows; k++) {
      const r = distance[k]!, x = sin * r, z = cos * r;
      let height = -0.02, kind = 0;
      if (r > 4.6 && range > 0) {
        const bend = noise(x * 0.35 + 7, z * 0.35 + 3) * 0.9, rise = smooth(4.8, 7.2, r);
        height = Math.max(height, range * rise * (0.62 * ridges(x * 0.5 + bend + 20, z * 0.5 - bend + 20, 6) + 0.75 * ridges(x * 0.17 + 5, z * 0.17 + 5, 2) - 0.14));
      }
      if (land > 0 && r > 2.9 && r < 5.4) {
        const body = smooth(2.9, 3.7, r) * (1 - smooth(4.4, 5.4, r));
        height = Math.max(height, body * land * (0.50 * ridges(x * 0.9 + 3, z * 0.9 + 8, 6) - 0.03));
      }
      if (ice > 0.02 && r > wall && r < 7) {
        // A cliff where the glacier meets the sea, and a snowfield that climbs gently behind it.
        const cliff = 0.016 + 0.044 * noise(sin * 7 + 5, cos * 7 + 5) * noise(sin * 31 + 5, cos * 31 + 5) + 0.012 * noise(sin * 31, cos * 31) + 0.007 * noise(sin * 260, cos * 260);
        // Its uneven crest is only at the front; the snow behind has its own long swells.
        const behind = smooth(0.02, 0.35, r - wall), crest = lerp(cliff, 0.030 + 0.02 * noise(x * 2.3 + 9, z * 2.3 + 9), behind);
        const field = (crest + 0.028 * (r - wall) + 0.05 * (noise(x * 1.1, z * 1.1) - 0.5) * smooth(0, 0.8, r - wall)) * ice - 0.012 * (1 - ice);
        if (field > height) { height = field; kind = 1; }
      }
      heights[c * rows + k] = height;
      kinds[c * rows + k] = kind;
    }
  }

  /** Steepness, sunlight, height, share of ice and distance at a step along the ray, and at the step before it. */
  const sunlight = [sunColor.r, sunColor.g, sunColor.b], surface = new Float64Array(5), before = new Float64Array(5), color = [0, 0, 0], face = [0, 0, 0], across = Math.max(1, Math.round(columns / 2048));
  for (let c = 0; c < columns; c++) {
    const heading = ((c + 0.5) / columns) * 2 * Math.PI, sin = Math.sin(heading), cos = Math.cos(heading), haze = horizonRadiance(heading, light);
    const left = ((c - across + columns) % columns) * rows, right = ((c + across) % columns) * rows, arc = (2 * across * 2 * Math.PI) / columns;
    // A tangent displacement towards the light, continuous across the panorama seam.
    const sunward = Math.sin(sun - heading);
    let filled = 0;
    const mix = (into: number[], r: number, g: number, b: number, far: number, slope: number) => {
      const air = 1 - clearness(far) * risesFromMist(slope);
      into[0] = lerp(r, haze[0], air); into[1] = lerp(g, haze[1], air); into[2] = lerp(b, haze[2], air);
    };
    // One spot between two steps. A steep slope covers many pixels in one step, so each gets its own rock and snow, from its place on the mountainside in kilometres.
    const paint = (u: number, slope: number) => {
      const at = (n: number) => lerp(before[n]!, surface[n]!, u), far = at(4), high = slope * far, frozen = at(3);
      const x = sin * far, z = cos * far, shift = 0.03 * sunward;
      // A texel spans more world space on distant slopes. Band-limit the geological
      // octaves before using them in nonlinear snow and lighting calculations, so
      // unresolved grain cannot turn into isolated bright or dark columns. The
      // same footprint applies to the sunward sample and all bearings, including wrap.
      const footprint = far * Math.max(2 * Math.PI / columns, REACH / tall);
      const filtered = (frequency: number, value: number) => lerp(0.5, value, snowDetailFade(footprint, frequency));
      const detail = mountainFaceDetail(noise, x, z, high);
      const displaced = mountainFaceDetail(noise, x + cos * shift, z - sin * shift, high);
      const gully = filtered(11, detail.gully), ledge = filtered(24, detail.ledge), grain = filtered(74, detail.grain);
      const lee = { gully: filtered(11, displaced.gully), ledge: filtered(24, displaced.ledge) };
      const rough = 0.62 * gully + 0.2 * ledge + 0.18 * grain - 0.44;
      const snow = lerp(1 - 0.92 * smooth(0.62, 0.98, Math.min(at(0), 1.25) + rough * 2.1 - at(2) * 0.25), 1, frozen), shade = 0.34 + 0.14 * smooth(0, 0.5, at(2));
      // The same pattern a little towards the sun tells which way each hump faces.
      const facing = lee.gully - gully + 0.5 * (lee.ledge - ledge);
      const lit = Math.max(0, at(1) * (1 - lerp(2.0, 0.5, frozen) * facing));
      // Bright deposited snow and more compact wind-scoured snow share
      // the same illumination. Never add rock reflectance under full snow.
      const compact = smooth(0.35, 0.85, at(0) + 0.40 * (ledge - 0.5));
      const reflectance = snowReflectance(compact, frozen, gully);
      const rockVariation = 0.35 + 0.7 * grain + 0.6 * ledge;
      const tone = (n: 0 | 1 | 2, rock: number, white: number, sky: number) =>
        terrainReflectance(rock, white, snow, rockVariation, reflectance) * (sunlight[n]! * 0.95 * lit + sky * shade * fill[n]);
      mix(color, tone(0, 0.085, 0.80, 0.36), tone(1, 0.076, 0.86, 0.60), tone(2, 0.075, 0.94, 0.95), far, slope);
    };
    for (let k = 0; k < rows; k++) {
      const i = c * rows + k, height = heights[i]!, far = distance[k]!, slope = height / far;
      const back = heights[i + Math.min(2, rows - 1 - k)]!, near = heights[i - (k ? 1 : 0)]!, nearer = heights[i - Math.min(2, k)]!;
      const outward = clamp((back - nearer) / (distance[Math.min(rows - 1, k + 2)]! - distance[Math.max(0, k - 2)]!), -2.5, 2.5);
      const sideways = clamp((heights[right + k]! - heights[left + k]!) / (arc * far), -2.5, 2.5);
      const isIce = kinds[i] === 1, gx = outward * sin + sideways * cos, gz = outward * cos - sideways * sin, steep = Math.hypot(gx, gz);
      const lit = Math.max(0, (-gx * sunAt.x + sunAt.y - gz * sunAt.z) / Math.hypot(1, steep));
      surface[0] = steep; surface[1] = lit; surface[2] = height; surface[3] = isIce ? 1 : 0; surface[4] = far;
      if (!k) before.set(surface);

      const top = Math.min(tall - 1, (slope / REACH) * tall), first = isIce && (!k || kinds[i - 1] !== 1) && far - front[c]! < 0.12;
      if (top > filled) {
        const start = k ? (near / distance[k - 1]! / REACH) * tall : 0, crack = noise(sin * 420 + 3, cos * 420 + 3), block = noise(sin * 110 + 3, cos * 110 + 3);
        // Calving fronts consist of irregular upright slabs, compressed strata and a snow lip.
        // Sample the circumference in world coordinates, not a mirrored angular texture.
        const facing = clamp(0.5 + 9 * (front[right / rows]! - front[left / rows]!) * Math.sin(heading - sun), 0.15, 1);
        const cap = 0.82 + 0.10 * block + 0.035 * crack;
        const fractureX = sin * far * 145, fractureZ = cos * far * 145;
        for (let y = Math.floor(filled); y <= Math.floor(top); y++) {
          const texel = (y * columns + c) * 4, u = clamp((y - start) / (top - start || 1), 0, 1);
          let shown: readonly number[];
          if (first) {
            // Broad fractures wander down the face, rather than forming uniform vertical stripes.
            const wandering = noise(fractureX + u * 4.5, fractureZ - u * 2.7);
            const fissure = smooth(0.68, 0.94, wandering) * smooth(0.15, 0.75, crack);
            const layer = 0.5 + 0.5 * Math.sin(26 * u + 2.6 * block + 1.1 * wandering);
            const compacted = 1 - 0.13 * smooth(0.72, 0.98, layer);
            const wet = 1 - smooth(0.03, 0.19, u);
            const snow = smooth(cap - 0.045, cap + 0.08, u);
            const capReflectance = snowReflectance(0.35, 1, block);
            const deep = (0.60 + 0.40 * smooth(0, 0.9, u)) * (0.72 + 0.34 * block) * (1 - 0.38 * fissure) * compacted * (1 - 0.18 * wet);
            const lightness = deep * (0.55 + 0.5 * facing);
            mix(face,
              lerp(0.42 * lightness + 0.06, 0.78 * capReflectance * (0.65 + 0.35 * facing), snow) * fill[0]!,
              lerp(0.72 * lightness + 0.06, 0.84 * capReflectance * (0.65 + 0.35 * facing), snow) * fill[1]!,
              lerp(0.95 * lightness + 0.05, 0.91 * capReflectance * (0.65 + 0.35 * facing), snow) * fill[2]!,
              far, (y / tall) * REACH);
            shown = face;
          } else {
            paint(u, (y / tall) * REACH);
            shown = color;
          }
          const cover = y === Math.floor(top) ? top - y : 1;
          // Kept opaque below the ridge even where the next, farther ridge starts in the same texel.
          if (data[texel + 3]! > 0 && y === Math.floor(filled)) {
            const old = data[texel + 3]! / 255;
            for (let n = 0; n < 3; n++) data[texel + n] = Math.round(lerp(encode[Math.round(clamp(shown[n]! / RANGE, 0, 1) * 4096)]!, data[texel + n]!, old));
            data[texel + 3] = Math.max(data[texel + 3]!, Math.round(cover * 255));
          } else {
            for (let n = 0; n < 3; n++) data[texel + n] = encode[Math.round(clamp(shown[n]! / RANGE, 0, 1) * 4096)]!;
            data[texel + 3] = Math.round(cover * 255);
          }
        }
        filled = top;
      }
      before.set(surface);
    }
    // Empty sky keeps the haze colour, so the ridge line gets no dark rim when the picture is made smaller.
    for (let y = Math.floor(filled) + 1; y < tall; y++) {
      const texel = (y * columns + c) * 4;
      for (let n = 0; n < 3; n++) data[texel + n] = encode[Math.round((haze[n]! / RANGE) * 4096)]!;
    }
  }

  const texture = new DataTexture(data, columns, tall);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export const createPanorama = (horizon: Horizon, columns: number, light: LightProfile = DAYLIGHT) => landOnCylinder(paintHorizon(horizon, columns, light), REACH, light);

/** A picture of the land on a cylinder that travels with the bear, up to `reach` times as high as it is wide. */
export function landOnCylinder(map: DataTexture, reach: number, light: LightProfile): Mesh<BufferGeometry, MeshBasicMaterial> {
  const sides = 72, positions: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * 2 * Math.PI;
    for (const v of [0, 1]) { positions.push(Math.sin(a) * RADIUS, v * reach * RADIUS, Math.cos(a) * RADIUS); uvs.push(i / sides, v); }
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)).setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)).setIndex(index);
  const material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, side: DoubleSide });
  material.color.setScalar(rangeOf(light));
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  // Behind the water, which then closes the shore line.
  mesh.renderOrder = -2;
  // Just under the water line, so no gap can open at the shore.
  mesh.position.y = -3;
  return mesh;
}
