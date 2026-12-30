// Stands in for the game's panorama module in a preview build: the painted land plus a prerendered landscape, L switches.
// Its imports are resolved as if this file lay beside the module it replaces.
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import * as painted from './panorama';
import { horizonRadiance } from './sky';
import settings from 'virtual:backdrop';

export * from './panorama';

const RADIUS = 1000, SIDES = 96, LIGHT = 'daylight';
let shown = new URLSearchParams(location.search).get('backdrop') !== 'painted';
const lands = new Set();

const pixels = async name => {
  const response = await fetch(name);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  // As bytes: no colour conversion and no premultiplied alpha.
  const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const context = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.width, image.height);
};
const [colour, data] = await Promise.all([pixels(settings.colour), pixels(settings.data)]);

/** The game's own haze over the picture, from the distance of every texel: the same formula as for the painted land. */
function paint(columns, light) {
  const step = colour.width / columns, rows = colour.height / step, out = new Uint8Array(columns * rows * 4), { range, reach, distanceMetresAt255: farthest } = settings;
  const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const encode = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
  for (let c = 0; c < columns; c++) {
    const haze = horizonRadiance(headingOf(c, columns), light);
    // Row 0 of the picture is its top, row 0 of the texture is the horizon.
    for (let r = 0; r < rows; r++) {
      let red = 0, green = 0, blue = 0, far = 0, cover = 0;
      for (let i = 0; i < step; i++) for (let j = 0; j < step; j++) {
        const at = ((rows - 1 - r) * step + i) * colour.width * 4 + (c * step + j) * 4;
        red += linear[colour.data[at]]; green += linear[colour.data[at + 1]]; blue += linear[colour.data[at + 2]];
        far += data.data[at]; cover += data.data[at + 1];
      }
      const n = step * step, slope = (r + 0.5) / rows * reach, km = far / n / 255 * farthest / 1000;
      const air = 1 - Math.exp(-((km / 15) ** 1.15)) * (1 - 0.6 * Math.exp(-slope / 0.0045)), texel = (r * columns + c) * 4;
      [red, green, blue].forEach((v, k) => { out[texel + k] = encode[Math.round(Math.min(1, (v / n * range * (1 - air) + haze[k] * air) / range) * 4096)]; });
      out[texel + 3] = Math.round(cover / n);
    }
  }
  const texture = new DataTexture(out, columns, rows);
  texture.colorSpace = SRGBColorSpace; texture.wrapS = RepeatWrapping; texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter; texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}

/** The picture runs clockwise from up-fjord, the game's headings from +Z towards +X. Both suns have to stand in the same place. */
const azimuthOf = (c, columns) => 2 * Math.PI * (c + 0.5) / columns;
let sunHeading = 0;
const headingOf = (c, columns) => sunHeading + settings.sunAzimuthDegrees * Math.PI / 180 - azimuthOf(c, columns);

function landscape(columns, light) {
  sunHeading = Math.atan2(light.sun.direction.x, light.sun.direction.z);
  const positions = [], uvs = [], index = [];
  for (let i = 0; i <= SIDES; i++) {
    const h = headingOf(i / SIDES * columns - 0.5, columns);
    for (const v of [0, 1]) { positions.push(Math.sin(h) * RADIUS, v * settings.reach * RADIUS, Math.cos(h) * RADIUS); uvs.push(i / SIDES, v); }
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)).setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)).setIndex(index);
  const material = new MeshBasicMaterial({ map: paint(columns, light), transparent: true, depthWrite: false, fog: false, side: DoubleSide });
  material.color.setScalar(settings.range);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'prerendered-backdrop'; mesh.frustumCulled = false; mesh.renderOrder = -2;
  return mesh;
}

const note = document.createElement('div');
Object.assign(note.style, { position: 'fixed', left: '50%', top: '10px', transform: 'translateX(-50%)', padding: '4px 10px', borderRadius: '6px', background: 'rgba(8,20,30,.6)', color: '#fff', font: '13px system-ui', pointerEvents: 'none', zIndex: 1000 });
document.body.append(note);

function apply() {
  let lit = false;
  for (const { land, fjord } of lands) {
    const on = shown && Boolean(fjord);
    lit ||= Boolean(fjord);
    // The scene may have given the painted land another material since, so ask the mesh.
    land.material.visible = !on;
    if (fjord) fjord.visible = on;
  }
  note.textContent = lands.size && !lit ? 'Backdrop: painted (the prerendered one exists for daylight only)' : `Backdrop: ${shown ? 'prerendered fjord' : 'painted'}. L switches`;
  document.documentElement.dataset.backdrop = shown && lit ? 'prerendered' : 'painted';
}
addEventListener('keydown', e => { if (e.code === 'KeyL' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { shown = !shown; apply(); } });

export function createPanorama(horizon, columns, light) {
  const land = painted.createPanorama(horizon, columns, light), { name = LIGHT } = light ?? {};
  const fjord = light && name === LIGHT ? landscape(colour.width, light) : null;
  if (fjord) land.add(fjord);
  lands.clear();
  lands.add({ land, fjord });
  // After the scene has chosen its materials.
  queueMicrotask(apply);
  return land;
}
