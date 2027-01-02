/** A bridge that hangs on two cables between two towers of concrete, after the Hardanger Bridge: its section nearly in real size, a third as long, and with towers less than half as high. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Shape, SphereGeometry, TubeGeometry, Vector2, Vector3, type Material } from 'three';
import { HUNG, type Stage } from '../sim/stage.ts';

/** From the real bridge: 14.5 m between the cables, towers of about 140 m over the road for 1310 m between them, and towers that stand right at the ends, on the shores, so no road hangs behind them. */
export const HANG = { side: 7.25, rise: 0.107, end: 11, low: 2.6, every: 10, slope: 0.42 } as const;
type Outline = (s: number) => readonly (readonly [side: number, up: number])[];

export function hangs(stage: Stage, a: number, b: number, along: (outline: Outline, every: number) => BufferGeometry, root: Group, dark: number) {
  const { road, level, bed, over } = stage, span = stage.tunnel?.cavern.span ?? HANG, ta = a + span.end, tb = b - span.end, high = HANG.low + (tb - ta) * HANG.rise, middle = (a + b) / 2, M = HUNG.middle;
  const steel = new MeshStandardMaterial({ color: 0xc9cccb, roughness: 0.55, metalness: 0.1 }), under = new MeshStandardMaterial({ color: 0x3f5563, roughness: 0.6, metalness: 0.1 }), salmon = new MeshStandardMaterial({ color: 0xc8794f, roughness: 0.6 }), concrete = new MeshStandardMaterial({ color: 0xb9b8b2, roughness: 0.85 }), rope = new MeshStandardMaterial({ color: 0xdfe3e4, roughness: 0.5, metalness: 0.3 }), red = new MeshStandardMaterial({ color: 0x300000, emissive: 0xff1408, emissiveIntensity: 5 });
  const show = (g: BufferGeometry, m: Material) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; root.add(o); return o; }, at = (s: number, side: number, y: number) => { const p = road.pointAt(s, side); return new Vector3(p.x, y, p.z); };
  // The closed box of steel under the road, 18 m wide and 3.2 m deep, with sharp noses on both sides against the wind: blue-grey below, and red lead on the slope at each edge.
  const [l, r] = HUNG.deck; show(along(() => [[l, -0.07], [r, -0.07], [r + 0.3, -1.25], [M + 5.4, -3.2], [M - 5.4, -3.2], [l - 0.3, -1.25]], 6), under);
  for (const [edge, way] of [[l, -1], [r, 1]] as const) { const skin = (from: number, to: number, out: number) => { const at = (u: number) => edge + way * (0.3 * u + out); const o = [[at(from), -0.07 - 1.18 * from], [at(from) + way * 0.02, -0.07 - 1.18 * from], [at(to) + way * 0.02, -0.07 - 1.18 * to], [at(to), -0.07 - 1.18 * to]] as const; return way > 0 ? o : o.slice().reverse(); }; show(along(() => skin(0.3, 1, 0.01), 6), salmon); show(along(() => skin(-0.12, 0.3, 0.02), 6), steel); }
  /** Height of a cable over the sea. */
  const cable = (s: number) => { const u = (s - middle) / (tb - middle); return level(middle) + HANG.low + (level(ta) + high - level(middle) - HANG.low) * u * u; };
  const ropes: Matrix4[] = [], line = (points: Vector3[]) => show(new TubeGeometry(new CatmullRomCurve3(points), points.length * 2, 0.3, 8), rope);
  for (const way of [-1, 1]) {
    line(Array.from({ length: 61 }, (_, n) => { const s = ta + ((tb - ta) * n) / 60; return at(s, M + way * HANG.side, cable(s)); }));
    for (let s = Math.ceil((ta + 6) / span.every) * span.every; s < tb - 5; s += span.every) { const foot = level(s) - 0.7, tall = cable(s) - foot, p = at(s, M + way * HANG.side, foot); ropes.push(new Matrix4().compose(p, new Quaternion(), new Vector3(1, tall, 1))); }
    // Behind a tower the cable carries nothing and runs straight down into the mountain, over the road.
    for (const [s, back] of [[ta, -1], [tb, 1]] as const) {
      const top = at(s, M + way * HANG.side, level(s) + high), q = road.pointAt(s), where = (u: number) => new Vector3(top.x + q.tx * back * u, top.y - HANG.slope * u, top.z + q.tz * back * u); let u = 10; while (u < 220) { const p = where(u); if (p.y < over(p.x, p.z) + 0.6) break; u++; }
      line([top, where(u / 2).add(new Vector3(0, -u * 0.006, 0)), where(u + 4)]); const p = where(u), block = show(new BoxGeometry(3.4, 4.4, 6), concrete); block.position.copy(p).setY(p.y - 1.4); block.rotation.y = Math.atan2(q.tx, q.tz);
    }
  }
  const thin = new InstancedMesh(new CylinderGeometry(0.05, 0.05, 1, 5).translate(0, 0.5, 0), rope, ropes.length); ropes.forEach((m, n) => thin.setMatrixAt(n, m)); thin.castShadow = true; thin.computeBoundingSphere(); root.add(thin);
  // The towers: two legs that lean towards each other, and three beams between them: under the road, a third of the way up with an arch under it, and at the top. Over that the legs go on as two horns, cut off at a slant.
  for (const s of [ta, tb]) {
    const q = road.pointAt(s, M), y = level(s), foot = Math.min(...[-14, 14].map((side) => { const p = road.pointAt(s, M + side); return bed.height(p.x, p.z); })) - 3, top = y + high, horn = top + high * 0.12, tower = new Group(); tower.position.set(q.x, 0, q.z); tower.rotation.y = Math.atan2(q.tx, q.tz); root.add(tower);
    const put = (g: BufferGeometry, m: Material = concrete) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; tower.add(o); }, lean = (h: number) => HANG.side + (11.2 - HANG.side) * ((top - h) / (top - y)), wide = (h: number) => 1.15 + 0.55 * ((top - h) / (top - foot)), deep = (h: number) => 1.6 + 0.8 * ((top - h) / (top - foot));
    for (const way of [-1, 1]) {
      put(leg(foot, top + high * 0.055, (h) => way * lean(h), wide, deep)); put(leg(top + high * 0.055, horn, (h) => { const u = (h - top - high * 0.055) / (horn - top - high * 0.055); return way * (lean(h) - wide(h) * u * 0.85); }, (h) => { const u = (h - top - high * 0.055) / (horn - top - high * 0.055); return wide(h) * (1 - u * 0.85); }, deep)); put(new SphereGeometry(0.22, 12, 8).translate(way * (lean(horn) - 0.9), horn + 0.2, 0), red);
    }
    const beam = (h: number, tall: number, arch: number) => { const w = lean(h), shape = new Shape([new Vector2(-w, h + tall / 2), new Vector2(-w, h - tall / 2 - arch)]); for (let k = 0; k <= 12; k++) { const u = (k / 12) * 2 - 1; shape.lineTo(u * (w - wide(h)), h - tall / 2 - arch * u * u); } shape.lineTo(w, h - tall / 2 - arch); shape.lineTo(w, h + tall / 2); put(new ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: false }).translate(0, 0, -1.1)); };
    beam(y - 5.4, 2.8, 0); beam(y + high * 0.32, 2.6, 0.7); beam(top - 2, 2.4, 0);
  }
  // Lamps on posts behind the right railing, with a short arm over the road.
  const post = new MeshStandardMaterial({ color: 0xd4d8d9, roughness: 0.5, metalness: 0.3 }), glass = new MeshStandardMaterial({ color: 0xf4f1e6, emissive: 0xffe2b0, emissiveIntensity: 6 * dark }), many = Math.round((tb - ta) / 30), lamps: Matrix4[] = Array.from({ length: many }, (_, n) => { const s = ta + ((n + 0.5) * (tb - ta)) / many, p = road.pointAt(s, HUNG.rail + 0.45); return new Matrix4().compose(new Vector3(p.x, level(s), p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(p.tx, p.tz)), new Vector3(1, 1, 1)); });
  // Right of the road is -x for what points along it.
  for (const [g, m] of [[new CylinderGeometry(0.06, 0.1, 8.5, 8).translate(0, 4.25, 0), post], [new CylinderGeometry(0.045, 0.045, 1.6, 6).rotateZ(Math.PI / 2 - 0.12).translate(0.78, 8.52, 0), post], [new BoxGeometry(0.75, 0.12, 0.3).translate(1.6, 8.6, 0), post], [new BoxGeometry(0.6, 0.04, 0.22).translate(1.6, 8.52, 0), glass]] as const) { const o = new InstancedMesh(g, m, lamps.length); lamps.forEach((l, n) => o.setMatrixAt(n, l)); o.castShadow = m === post; o.computeBoundingSphere(); root.add(o); }
}
/** A leg from `foot` to `top`, with its middle, half its width and half its depth at each height. */
function leg(foot: number, top: number, middle: (h: number) => number, wide: (h: number) => number, deep: (h: number) => number): BufferGeometry {
  const MANY = 10, at: number[] = []; const ring = (n: number) => { const h = foot + ((top - foot) * n) / MANY, m = middle(h), w = wide(h), d = deep(h); return [[m - w, h, -d], [m + w, h, -d], [m + w, h, d], [m - w, h, d]] as const; };
  for (let n = 0; n < MANY; n++) { const p = ring(n), q = ring(n + 1); for (let k = 0; k < 4; k++) { const l = (k + 1) % 4; at.push(...p[k]!, ...q[k]!, ...q[l]!, ...p[k]!, ...q[l]!, ...p[l]!); } }
  const [e, f, g, i] = ring(MANY); at.push(...e!, ...i!, ...g!, ...e!, ...g!, ...f!); const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); o.computeVertexNormals(); return o;
}
