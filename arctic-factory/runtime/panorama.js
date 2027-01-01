// Page behind panorama.mjs: draws the verified scene in every direction and hands back plain pixels.
import { HalfFloatType, MeshBasicNodeMaterial, NearestFilter, NoToneMapping, RenderTarget } from 'three/webgpu';
import { cameraPosition, positionWorld, vec4 } from 'three/tsl';
import { createRuntime, loadScenePackage } from './src/index.js';
import { gpuIdle } from './src/backend.js';
import { planFaces, projectCylinder, ringOf } from './src/panorama.js';

const half = h => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return e === 31 ? NaN : e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * m / 1024; };
const HALF = Float32Array.from({ length: 65536 }, (_, h) => half(h));
const srgb = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

/** WebGPU pads rows to 256 bytes; the face width is chosen so that there is no padding. */
async function read(renderer, target) {
  const { width, height } = target, pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
  if (!(pixels instanceof Uint16Array) || pixels.length !== width * height * 4) throw new Error(`Unexpected readback of ${pixels.length} values`);
  return pixels;
}

window.capturePanorama = async o => {
  const pkg = await loadScenePackage('/package/', { buildKind: 'isolated' });
  const raw = pkg.scene.lightingProfiles.find(p => p.id === o.profile);
  if (!raw) throw new Error(`Unknown lighting profile ${o.profile}`);
  // The package stays as verified; what is changed for this picture is changed in a copy and written in the receipt.
  // No haze: whoever shows the picture adds its own from the distance map.
  const light = { ...raw, id: 'panorama', sunAzimuthDegrees: o.sunAzimuth ?? raw.sunAzimuthDegrees, sunElevationDegrees: o.sunElevation ?? raw.sunElevationDegrees, haze: { ...raw.haze, densityPerMetre: 0 } };
  const faces = planFaces({ eye: o.eye, reach: o.reach, count: o.faces }), near = 1, far = o.far;
  const cameras = faces.map((f, i) => ({ id: `face-${i}`, near, far, ...f }));
  const assets = pkg.scene.dependencies.map(d => d.assetId), left = assets.filter(a => o.without.includes(a));
  const scene = { ...pkg.scene, cameras, lightingProfiles: [light],
    instances: ringOf(pkg.scene.instances.filter(i => !o.without.includes(i.assetId)).map(i => ({ ...i, lodPolicy: { type: 'fixed', level: o.level } })), o.eye, o.ring) };
  const height = Math.round(o.facePixels / 8) * 8, width = Math.round(height * faces[0].aspect / 32) * 32;
  const canvas = document.getElementById('view'), runtime = await createRuntime({ ...pkg, scene }, { canvas, width: Math.max(16, Math.round(width / 16)), height: Math.max(16, Math.round(height / 16)), mode: 'forceWebGPU', anisotropy: o.anisotropy, ring: { eye: o.eye, copies: o.ring } });
  const { renderer } = runtime, seen = runtime.scene, distance = new MeshBasicNodeMaterial({ fog: false });
  distance.outputNode = vec4(positionWorld.sub(cameraPosition).xz.length().div(1000), 0, 0, 1);
  const picture = new RenderTarget(width, height, { type: HalfFloatType, samples: 4 }), map = new RenderTarget(width, height, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter });
  const water = seen.getObjectByName('water');
  if (!water) throw new Error('The scene has no object named water');
  const images = [];
  for (const c of cameras) {
    runtime.select(c.id, 'panorama');
    runtime.camera.aspect = width / height; runtime.camera.updateProjectionMatrix();
    runtime.render(0); // sets the depth mode and draws the shadow maps for this view
    const kept = { background: seen.backgroundNode, tone: renderer.toneMapping };
    seen.backgroundNode = null; seen.background = null; water.visible = false;
    renderer.toneMapping = NoToneMapping; renderer.setClearColor(0, 0);
    renderer.setRenderTarget(picture); renderer.clear(); renderer.render(seen, runtime.camera);
    seen.overrideMaterial = distance; renderer.setRenderTarget(map); renderer.clear(); renderer.render(seen, runtime.camera);
    seen.overrideMaterial = null; renderer.setRenderTarget(null);
    seen.backgroundNode = kept.background; water.visible = true; renderer.toneMapping = kept.tone;
    await gpuIdle(renderer);
    images.push({ picture: await read(renderer, picture), map: await read(renderer, map) });
    window.panoramaProgress = images.length;
  }
  const report = runtime.report(), { columns, rows, reach } = o, texels = columns * rows;
  if (report.errors.length) throw new Error(report.errors.join('; '));
  // White, evenly scattering ground becomes 1 under this illuminance: that of the sun, unless the sky outshines it.
  const unit = Math.PI / ((o.white ?? light.sunIlluminanceLux) * report.lighting.exposure);
  const colour = new Uint8Array(texels * 3), data = new Uint8Array(texels * 3); let clipped = 0, covered = 0;
  const spread = Math.max(1, height / (2 * Math.tan(faces[0].verticalFovDegrees * Math.PI / 360)) / (rows / reach));
  const n = Math.max(1, Math.ceil(spread));
  projectCylinder(faces, { columns, rows, reach, width, height, near, far }, (texel, face, x, y) => {
    const { picture: p, map: m } = images[face], sum = [0, 0, 0, 0];
    // A small box over what the texel covers; each sample is bilinear.
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const u = Math.min(width - 1.001, Math.max(0, x - 0.5 + ((i + 0.5) / n - 0.5) * spread)), v = Math.min(height - 1.001, Math.max(0, y - 0.5 + ((j + 0.5) / n - 0.5) * spread));
      const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b;
      for (const [q, w] of [[b * width + a, (1 - s) * (1 - t)], [b * width + a + 1, s * (1 - t)], [(b + 1) * width + a, (1 - s) * t], [(b + 1) * width + a + 1, s * t]])
        for (let k = 0; k < 4; k++) sum[k] += HALF[p[q * 4 + k]] * w;
    }
    // Nearest land in the neighbourhood, so a ridge line never gets the distance of the sky.
    let near = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const q = Math.min(height - 1, Math.max(0, Math.floor(y) + i)) * width + Math.min(width - 1, Math.max(0, Math.floor(x) + j)), d = HALF[m[q * 4]];
      if (d > 0 && (!near || d < near)) near = d;
    }
    // Rows of the pictures run from the top down.
    const at = ((rows - 1 - Math.floor(texel / columns)) * columns + texel % columns) * 3, cover = Math.min(1, Math.max(0, sum[3] / (n * n)));
    for (let k = 0; k < 3; k++) {
      const v = cover > 0.004 ? sum[k] / sum[3] * unit / o.range : 0;
      if (v > 1) clipped++;
      colour[at + k] = Math.round(255 * srgb(Math.min(1, Math.max(0, v))));
    }
    data[at] = Math.min(255, Math.round(near / (far / 1000) * 255)); data[at + 1] = Math.round(cover * 255);
    if (cover > 0.5) covered++;
  });
  fillSky(colour, data, columns, rows);
  const encoded = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
  runtime.dispose();
  const small = new Uint8Array(await (await copy(colour, columns, rows)).arrayBuffer());
  return { colour: encoded(colour), small: encoded(small), data: encoded(data), receipt: { lighting: report.lighting, backend: report.backend, sampling: report.sampling, package: pkg.receipt, without: left, faces: { count: faces.length, width, height, samples: 4, texelSpread: spread }, clippedShare: clipped / texels / 3, landShare: covered / texels } };
};

/** Sky texels take colour and distance from the ridge below them, so a smaller copy of the picture gets no dark rim. */
function fillSky(colour, data, columns, rows) {
  for (let c = 0; c < columns; c++) for (let r = rows - 2; r >= 0; r--) {
    const at = (r * columns + c) * 3, below = at + columns * 3;
    if (data[at + 1] > 1) continue;
    for (let k = 0; k < 3; k++) colour[at + k] = colour[below + k];
    data[at] = data[below];
  }
}
/** A lossy copy that is small enough to load in a game. The PNG stays the original. */
function copy(colour, width, height) {
  const canvas = new OffscreenCanvas(width, height), image = new ImageData(width, height);
  for (let i = 0; i < width * height; i++) { for (let k = 0; k < 3; k++) image.data[i * 4 + k] = colour[i * 3 + k]; image.data[i * 4 + 3] = 255; }
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.92 });
}
window.panoramaReady = true;
