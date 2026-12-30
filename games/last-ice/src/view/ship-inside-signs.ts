import { CanvasTexture, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from 'three';

type Ink = CanvasRenderingContext2D;
interface Sign { w: number; h: number; draw: (x: Ink, w: number, h: number) => void }

const text = (x: Ink, s: string, at: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center', weight = 700) => { x.fillStyle = color; x.font = `${weight} ${size}px "Arial Narrow", Arial, sans-serif`; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(s, at, y); };
/** Letters sprayed through a stencil: narrow bridges cut through them, the rest worn. */
const stencil = (s: string, w: number, color = '#e3e0d3'): Sign => ({ w, h: 96, draw: (x, _, h) => {
  text(x, s, w / 2, h / 2 + 4, 88, color, 'center', 800); x.globalCompositeOperation = 'destination-out';
  x.fillStyle = '#000'; for (let n = 0; n < w * 0.7; n++) { const r = Math.abs(Math.sin(n * 71.3 + w)) ** 3 * 3.4; x.fillRect(Math.abs(Math.sin(n * 12.9 + w)) * w, Math.abs(Math.sin(n * 78.2)) * h, r, r); }
  x.fillRect(0, h * 0.47, w, 4); x.globalCompositeOperation = 'source-over';
} });
/** An enamelled plate with lines of text. */
const plate = (back: string, front: string, lines: string[], w = 256, h = 128): Sign => ({ w, h, draw: (x) => {
  x.fillStyle = back; x.fillRect(0, 0, w, h); x.strokeStyle = front; x.lineWidth = 4; x.strokeRect(8, 8, w - 16, h - 16); lines.forEach((l, n) => text(x, l, w / 2, h * (n + 0.75) / (lines.length + 0.5), Math.min(h / (lines.length + 0.6), (w * 1.4) / l.length), front));
  x.fillStyle = 'rgba(70,60,40,.16)'; for (let n = 0; n < 30; n++) x.fillRect(Math.abs(Math.sin(n * 3.7)) * w, Math.abs(Math.sin(n * 9.1)) * h, 14, 3);
} });
const dial = (unit: string, red = 0.8): Sign => ({ w: 128, h: 128, draw: (x) => {
  x.translate(64, 64); x.fillStyle = '#23262a'; x.beginPath(); x.arc(0, 0, 63, 0, 7); x.fill(); x.fillStyle = '#ddd9c8'; x.beginPath(); x.arc(0, 0, 55, 0, 7); x.fill();
  const a = (t: number) => (0.75 + t * 1.5) * Math.PI; x.lineWidth = 6; x.strokeStyle = '#a63a2a'; x.beginPath(); x.arc(0, 0, 47, a(red), a(1)); x.stroke();
  x.strokeStyle = '#1b1b1b'; for (let n = 0; n <= 10; n++) { const c = Math.cos(a(n / 10)), s = Math.sin(a(n / 10)); x.lineWidth = n % 5 ? 2 : 4; x.beginPath(); x.moveTo(c * 40, s * 40); x.lineTo(c * 50, s * 50); x.stroke(); }
  text(x, unit, 0, 28, 17, '#222');
} });
/** A dark screen with something on it. */
const screen = (draw: (x: Ink, w: number, h: number) => void, w = 256, h = 160): Sign => ({ w, h, draw: (x) => { x.fillStyle = '#04090b'; x.fillRect(0, 0, w, h); draw(x, w, h); } });

const INK = '#2b3032';
const SIGNS = {
  'deck-2': stencil('DECK 2', 360, INK), 'deck-3': stencil('DECK 3', 360, INK), 'deck-4': stencil('DECK 4', 360, INK), 'deck-5': stencil('DECK 5', 360, INK), 'bridge': stencil('BRIDGE ↑', 540, INK),
  'hold': stencil('HOLD 1', 330), 'hold-fwd': stencil('FWD', 190), 'engine-room': stencil('ENGINE ROOM', 640, INK), 'swl': stencil('SWL 25 T', 420), 'fr-40': stencil('FR 40', 250), 'fr-48': stencil('FR 48', 250, INK), 'fr-56': stencil('FR 56', 250, INK), 'fr-64': stencil('FR 64', 250, INK),
  'me-1': stencil('MAIN ENGINE 1', 700), 'me-2': stencil('MAIN ENGINE 2', 700), 'tank': stencil('LUB OIL 14.2 m³', 760, INK), 'tank-2': stencil('BILGE WATER 9.0 m³', 900, INK), 'clear': stencil('KEEP CLEAR', 610, '#d3a83a'),
  'crate-up': { w: 200, h: 200, draw: (x) => { x.fillStyle = 'rgba(28,24,20,1)'; for (const a of [55, 145]) { x.beginPath(); x.moveTo(a, 18); x.lineTo(a + 34, 70); x.lineTo(a + 12, 70); x.lineTo(a + 12, 150); x.lineTo(a - 12, 150); x.lineTo(a - 12, 70); x.lineTo(a - 34, 70); x.fill(); } x.fillRect(16, 166, 168, 12); } } as Sign,
  'crate-text': { w: 420, h: 200, draw: (x) => { text(x, 'POLARIS SHIPPING', 210, 36, 42, '#1f1a16'); text(x, 'PUMP PARTS  1 OF 1', 210, 92, 36, '#1f1a16'); text(x, 'GROSS 840 KG', 210, 146, 36, '#1f1a16'); } } as Sign,
  'noise': plate('#28577a', '#e6e6de', ['EAR PROTECTION', 'MUST BE WORN']), 'hot': plate('#c39a32', '#1a1a18', ['HOT', 'SURFACE']), 'volts': plate('#c39a32', '#1a1a18', ['DANGER', '690 V']), 'smoke': plate('#a83427', '#eee8dc', ['NO SMOKING', 'NO NAKED LIGHT']), 'exit': plate('#2c6b4c', '#e6eee6', ['ESCAPE', 'ROUTE  ↑'], 256, 128), 'steam': plate('#c39a32', '#1a1a18', ['STEAM', 'BLOWDOWN']), 'fire': plate('#a83427', '#eee8dc', ['FIRE', 'HOSE 3']), 'name': plate('#b7a56b', '#2a2418', ['M/V POLARIS KRONA', 'ICE CLASS PC 2', 'BUILT 1987'], 320, 170),
  'bar': dial('bar'), 'temp': dial('°C', 0.85), 'rpm': dial('rpm'), 'volt': dial('kV'), 'knots': dial('knots'), 'rudder': dial('rudder', 1),
  // A row of meters, lamps and switches for a switchboard door.
  'switches': { w: 256, h: 256, draw: (x, w, h) => { x.fillStyle = '#8c918c'; x.fillRect(0, 0, w, h); for (let n = 0; n < 3; n++) { const a = 22 + n * 76; x.fillStyle = '#16181a'; x.fillRect(a, 16, 62, 62); x.fillStyle = '#d8d6c8'; x.fillRect(a + 5, 21, 52, 40); x.strokeStyle = '#181818'; x.lineWidth = 3; x.beginPath(); x.moveTo(a + 48, 60); x.lineTo(a + 16 + n * 9, 32); x.stroke(); } for (let r = 0; r < 2; r++) for (let n = 0; n < 5; n++) { x.fillStyle = '#1c1e20'; x.beginPath(); x.arc(38 + n * 45, 118 + r * 66, 14, 0, 7); x.fill(); x.fillStyle = ['#5e2a22', '#2c5038', '#6a5a2c', '#33383c', '#33383c'][(n + r) % 5]!; x.beginPath(); x.arc(38 + n * 45, 118 + r * 66, 9, 0, 7); x.fill(); x.fillStyle = '#e4e2d6'; x.fillRect(22 + n * 45, 138 + r * 66, 32, 9); } } } as Sign,
  'chart': { w: 512, h: 340, draw: (x, w, h) => {
    x.fillStyle = '#d9d6c4'; x.fillRect(0, 0, w, h); x.strokeStyle = '#8b98a0'; x.lineWidth = 1; for (let n = 0; n < 14; n++) { x.beginPath(); x.moveTo(n * 40, 0); x.lineTo(n * 40 + 14, h); x.moveTo(0, n * 30); x.lineTo(w, n * 30 - 8); x.stroke(); }
    for (let r = 0; r < 4; r++) { x.fillStyle = ['#b9cdd3', '#cad6d4', '#cfc6a0', '#bfb488'][r]!; x.beginPath(); for (let n = 0; n <= 40; n++) { const a = n / 40 * 6.283, k = (150 - r * 34) * (1 + Math.sin(a * 3 + 1) * 0.2 + Math.sin(a * 7) * 0.08); x.lineTo(360 + Math.cos(a) * k, 110 + Math.sin(a) * k * 0.8); } x.fill(); x.strokeStyle = '#6f7a78'; x.stroke(); }
    for (let n = 0; n < 60; n++) text(x, String(20 + (n * 37) % 180), Math.abs(Math.sin(n * 5.1)) * w, Math.abs(Math.sin(n * 2.3)) * h, 10, '#5a6468', 'center', 400);
    x.strokeStyle = '#7c2f4a'; x.lineWidth = 2; x.beginPath(); x.moveTo(30, 320); x.lineTo(130, 210); x.lineTo(190, 190); x.stroke(); x.beginPath(); x.arc(100, 80, 46, 0, 7); x.stroke(); x.strokeRect(6, 6, w - 12, h - 12); } } as Sign,
  'papers': { w: 320, h: 220, draw: (x, w, h) => { x.fillStyle = '#7d6647'; x.fillRect(0, 0, w, h); for (let n = 0; n < 7; n++) { const a = 12 + (n % 4) * 76, y = 12 + Math.floor(n / 4) * 104; x.fillStyle = ['#ddd9cc', '#d3dbdc', '#dfd3a8'][n % 3]!; x.fillRect(a, y, 62 + (n % 2) * 6, 84); x.fillStyle = 'rgba(40,44,48,.75)'; for (let l = 0; l < 9; l++) x.fillRect(a + 7, y + 10 + l * 8, 26 + ((l * 13 + n * 7) % 24), 2.5); } } } as Sign,
  // What people left on the bridge: a watch list, orders for the night, spines of manuals, a calendar, notes.
  'watch': { w: 220, h: 300, draw: (x, w, h) => { x.fillStyle = '#d9d6c9'; x.fillRect(0, 0, w, h); text(x, 'WATCH LIST', w / 2, 24, 22, '#1c2226'); ['00-04  LINDQVIST', '04-08  AALTO', '08-12  BERG', '12-16  LINDQVIST', '16-20  AALTO', '20-24  BERG'].forEach((l, n) => { text(x, l, 16, 62 + n * 26, 16, '#2a3034', 'left', 400); x.fillStyle = '#9aa0a0'; x.fillRect(12, 75 + n * 26, w - 24, 1); }); x.strokeStyle = '#274a8a'; x.lineWidth = 2; x.beginPath(); for (let n = 0; n < 60; n++) x.lineTo(24 + n * 2.6, 246 + Math.sin(n * 0.9) * 7 * Math.sin(n * 0.21)); x.stroke(); x.fillStyle = 'rgba(110,70,30,.25)'; x.beginPath(); x.arc(170, 260, 26, 0, 7); x.arc(170, 260, 22, 0, 7, true); x.fill(); } } as Sign,
  'orders': { w: 220, h: 300, draw: (x, w, h) => { x.fillStyle = '#e0ddd2'; x.fillRect(0, 0, w, h); text(x, 'NIGHT ORDERS', w / 2, 24, 22, '#1c2226'); x.strokeStyle = '#26386a'; x.lineWidth = 1.7; for (let r = 0; r < 9; r++) { x.beginPath(); for (let n = 0; n < 72 - (r * 17) % 30; n++) x.lineTo(16 + n * 2.6, 58 + r * 25 + Math.sin(n * 1.3 + r) * 4 * Math.sin(n * 0.37 + r * 2) + Math.sin(n * 0.7) * 2); x.stroke(); } } } as Sign,
  'spines': { w: 512, h: 128, draw: (x, w, h) => { x.fillStyle = '#0c0d0e'; x.fillRect(0, 0, w, h); const c = ['#5e1f1a', '#1d3350', '#20382c', '#8a836f', '#2a2a2c', '#6b5520', '#173a48', '#a3a094']; let p = 2; for (let n = 0; p < w - 16; n++) { const t = 15 + (n * 13) % 20, y = (n * 7) % 5 * 4; x.fillStyle = c[(n * 5) % 8]!; x.fillRect(p, y, t, h - y); x.fillStyle = 'rgba(255,255,255,.14)'; x.fillRect(p, y, 2, h); x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(p + t - 3, y, 3, h); x.save(); x.translate(p + t / 2, h * 0.55); x.rotate(-Math.PI / 2); text(x, ['SOLAS', 'RADAR 2', 'ICE NAV', 'GMDSS', 'STABILITY', 'PILOT 9', 'ENGINE', 'TIDES', 'LOG 41'][n % 9]!, 0, 0, Math.min(15, t * 0.6), '#d5cfb8'); x.restore(); p += t + 1; } } } as Sign,
  'calendar': { w: 200, h: 260, draw: (x, w, h) => { x.fillStyle = '#dcd9cd'; x.fillRect(0, 0, w, h); const g = x.createLinearGradient(0, 0, 0, 120); g.addColorStop(0, '#27506e'); g.addColorStop(0.6, '#c98d62'); g.addColorStop(1, '#e6e8e6'); x.fillStyle = g; x.fillRect(0, 0, w, 120); x.fillStyle = '#4a5a66'; x.beginPath(); x.moveTo(0, 104); x.lineTo(50, 60); x.lineTo(80, 86); x.lineTo(130, 44); x.lineTo(200, 100); x.lineTo(200, 120); x.lineTo(0, 120); x.fill(); text(x, 'FEBRUARY', w / 2, 136, 17, '#7c2a20'); for (let n = 0; n < 28; n++) { const a = 22 + (n % 7) * 26, y = 160 + Math.floor(n / 7) * 24; text(x, String(n + 1), a, y, 13, n % 7 > 4 ? '#9a3a2c' : '#2a3034', 'center', 400); if (n < 17) { x.strokeStyle = '#9a3a2c'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(a - 8, y - 8); x.lineTo(a + 8, y + 8); x.stroke(); } } } } as Sign,
  'station': plate('#1f2a33', '#d5dad8', ['BRIDGE', 'NO ENTRY DURING ICE WORK'], 420, 110),
  'mug': { w: 128, h: 64, draw: (x, w, h) => { x.fillStyle = '#c9c4b4'; x.fillRect(0, 0, w, h); text(x, 'POLARIS', w / 2, h / 2, 24, '#24405c'); } } as Sign,
  'keys': { w: 256, h: 96, draw: (x, w, h) => { x.fillStyle = '#25292c'; x.fillRect(0, 0, w, h); for (let r = 0; r < 4; r++) for (let n = 0; n < 12; n++) { x.fillStyle = (n * 5 + r * 3) % 11 ? '#4c5357' : ['#8a4034', '#96803a', '#3f6e50'][n % 3]!; x.fillRect(10 + n * 20, 9 + r * 21, 15, 14); } } } as Sign,
  'radar': screen((x, w, h) => { x.strokeStyle = '#1d5a48'; x.lineWidth = 2; for (const r of [28, 56, 84, 112]) { x.beginPath(); x.arc(w / 2, h / 2, r, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(w / 2, 10); x.lineTo(w / 2, h - 10); x.moveTo(w / 2 - 118, h / 2); x.lineTo(w / 2 + 118, h / 2); x.stroke();
    const g = x.createConicGradient(-1, w / 2, h / 2); g.addColorStop(0, 'rgba(70,200,150,0)'); g.addColorStop(0.8, 'rgba(70,200,150,0)'); g.addColorStop(1, 'rgba(70,200,150,.5)'); x.fillStyle = g; x.beginPath(); x.arc(w / 2, h / 2, 112, 0, 7); x.fill();
    x.fillStyle = '#c9b25a'; for (let n = 0; n < 70; n++) { const a = 0.4 + Math.sin(n * 7.7) * 0.7, r = 66 + Math.sin(n * 3.1) * 20; x.fillRect(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 5, 3); } text(x, 'RNG 6 NM', 40, 14, 14, '#58b89a', 'center', 400); }, 256, 240),
  'plot': screen((x, w, h) => { x.fillStyle = '#143446'; x.fillRect(0, 0, w, h); x.fillStyle = '#6c673f'; x.beginPath(); x.moveTo(w, 0); x.lineTo(w * 0.6, 0); x.lineTo(w * 0.7, h * 0.3); x.lineTo(w * 0.86, h * 0.42); x.lineTo(w, h * 0.7); x.fill(); x.strokeStyle = '#4b7f93'; for (let n = 0; n < 4; n++) { x.beginPath(); x.arc(w * 0.9, 10, 90 + n * 22, 1.4, 3.2); x.stroke(); } x.strokeStyle = '#c56a58'; x.lineWidth = 2; x.beginPath(); x.moveTo(20, h - 14); x.lineTo(90, 90); x.lineTo(120, 40); x.stroke(); x.fillStyle = '#dfe6e2'; x.fillRect(86, 86, 8, 8); text(x, 'HDG 004.2   SOG 0.0', 78, h - 10, 13, '#c9d6d2', 'center', 400); }),
  'data': screen((x, w) => { ['SHAFT RPM', 'FUEL RACK', 'EXH TEMP', 'LUB OIL', 'JACKET W'].forEach((l, n) => { text(x, l, 12, 20 + n * 30, 15, '#8fb7b0', 'left', 400); x.fillStyle = '#1c3a3c'; x.fillRect(112, 12 + n * 30, w - 128, 14); x.fillStyle = n === 2 ? '#b98a3a' : '#4aa98a'; x.fillRect(112, 12 + n * 30, (w - 128) * (0.35 + ((n * 37) % 50) / 100), 14); }); }),
  'lights': { w: 256, h: 32, draw: (x, w, h) => { x.fillStyle = '#050505'; x.fillRect(0, 0, w, h); for (let n = 0; n < 8; n++) { x.fillStyle = ['#4fae76', '#4fae76', '#c49238', '#121212', '#4fae76', '#121212', '#b8402e', '#4fae76'][n]!; x.beginPath(); x.arc(16 + n * 32, 16, 8, 0, 7); x.fill(); } } } as Sign,
} satisfies Record<string, Sign>;
export type SignName = keyof typeof SIGNS;

export interface Signs { print: MeshStandardMaterial; lit: MeshStandardMaterial; /** A flat piece with the sign on it, facing +Z, as high as given. */ quad(name: SignName, high: number): BufferGeometry }
/** All lettering, dials and screens of the ship on one picture, so they cost one call per room. */
export function signs(): Signs {
  const W = 2048, H = 2048, c = document.createElement('canvas'), at = {} as Record<SignName, [number, number]>; c.width = W; c.height = H;
  const x = c.getContext('2d')!; let px = 4, py = 4, row = 0;
  for (const [name, s] of (Object.entries(SIGNS) as [SignName, Sign][]).sort((a, b) => b[1].h - a[1].h)) {
    if (px + s.w > W - 4) { px = 4; py += row + 8; row = 0; }
    at[name] = [px, py]; x.save(); x.beginPath(); x.rect(px, py, s.w, s.h); x.clip(); x.translate(px, py); s.draw(x, s.w, s.h); x.restore(); px += s.w + 8; row = Math.max(row, s.h);
  }
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  return {
    print: new MeshStandardMaterial({ map, alphaTest: 0.45, roughness: 0.62, metalness: 0.05, color: 0xb8b8b8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lit: new MeshStandardMaterial({ color: 0x050607, roughness: 0.25, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    quad(name, high) {
      const s: Sign = SIGNS[name], [a, b] = at[name], g = new PlaneGeometry((high * s.w) / s.h, high), uv = g.attributes.uv!;
      for (let n = 0; n < 4; n++) uv.setXY(n, (a + uv.getX(n) * s.w) / W, 1 - (b + (1 - uv.getY(n)) * s.h) / H);
      return g;
    },
  };
}
