/** Deck floods: place and strength. Their light on the ship herself is painted into her materials, because only five real lamps shine at a time. */
export const FLOODS = [[-7.9, 16.4, 10.6, 34], [7.9, 16.4, 10.6, 34], [-6.3, 18, 43.6, 13], [6.3, 18, 43.6, 13], [0, 24.6, 26, 40], [0, 13.9, 2.6, 12], [-8.2, 12.4, 64, 9], [8.2, 12.4, 64, 9], [0, 12.4, 73.4, 14], [0, 24.6, 57, 14]] as const;
/** Metres between the lamps along her side. */
export const LAMPS_EVERY = 13;
const f = (n: number) => n.toFixed(2);

/** What the lamps throw on her, for every material and for the ice. */
export const WASH = `
  uniform float uPow;
  float every(float x, float p) { return (abs(fract(x / p + 0.5) - 0.5)) * p; }
  const vec4 FLOOD[${FLOODS.length}] = vec4[${FLOODS.length}](${FLOODS.map((l) => `vec4(${l.map(f).join(', ')})`).join(', ')});
  vec3 wash(vec3 W, vec3 N) { float s = 0.0; for (int i = 0; i < ${FLOODS.length}; i++) { vec3 d = FLOOD[i].xyz - W; float r = dot(d, d); s += max(dot(N, d), 0.0) / sqrt(r) * FLOOD[i].w / (r + 9.0); } return s * uPow * vec3(1.0, 0.74, 0.45) * 0.42; }
  // Lamps under the deck's edge throw cones down her side.
  vec3 cones(vec3 W) { if (W.z < 0.5 || abs(W.x) < 8.7) return vec3(0.0); float a = every(W.z - 5.5, ${LAMPS_EVERY.toFixed(1)}), d = max(8.2 - W.y, 0.0) + 0.35; return uPow * vec3(1.0, 0.74, 0.45) * step(W.y, 8.35) * exp(-pow(a / (0.35 + d * 0.62), 2.0)) * 1.05 / (0.9 + d * 0.55 + d * d * 0.06); }
`;

export const HELP = `${WASH}
  // A line of half width w around d = 0 that fades out instead of flickering when it is thinner than a pixel; px is the size of a pixel in metres.
  float lineP(float d, float w, float px) { return clamp((w - abs(d)) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / px); }
  float lineAt(float d, float w) { return lineP(d, w, fwidth(d) + 1e-5); }
  float luck(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
  uniform sampler2D pPeel, pPeelN, pRustC, uGrime;
  float N1(vec2 p) { return texture2D(pNoise, p).r; }
  // The same without its small shapes.
  float S1(vec2 p) { return texture2D(pNoise, p, 3.6).r; }
  // How rusty the photographed flaking paint is there.
  float flaked(vec3 c) { return smoothstep(0.16, 0.42, (c.r - c.b) / (c.r + c.g + c.b + 0.004)); }
  // Rust that runs down from a point in thin threads: ds beside it, dy below it.
  float runs(vec2 q, float ds, float dy, float wide, float len) { if (dy < 0.0 || dy > len) return 0.0; float t = dy / len; return smoothstep(wide * (0.55 + 0.75 * t), wide * 0.1, abs(ds)) * smoothstep(0.28 + 0.3 * t, 0.62 + 0.12 * t, N1(vec2(q.x * 1.9, q.y * 0.045)) * 0.7 + N1(vec2(q.x * 5.3, q.y * 0.11)) * 0.3 + 0.16 * exp(-t * 6.0)) * (1.0 - t) * smoothstep(0.0, 0.03, dy); }
  // Single long scratches, each a little bent, none like the next. x: the groove, y: paint pushed up beside it.
  vec2 scratch(vec2 q, float a, float row, float len, float wide, float many, float px) {
    float c = cos(a), e = sin(a); q = vec2(q.x * c + q.y * e, q.y * c - q.x * e); float r = floor(q.y / row), o = q.x + luck(vec2(r, 7.0)) * len * 5.0, k = floor(o / len), h = luck(vec2(r, k)); if (h > many) return vec2(0.0);
    float t = o / len - k, d = (q.y / row - r - 0.5 - (luck(vec2(k, r + 3.0)) - 0.5) * 0.5) * row + (t - 0.5) * (t - 0.5) * (luck(vec2(k + 5.0, r)) - 0.5) * row * 0.9, w = wide * (0.4 + luck(vec2(r + 1.0, k)) * 1.2), tip = smoothstep(0.0, 0.3, t) * smoothstep(1.0, 0.55 + 0.4 * h / many, t);
    w *= tip * (0.6 + 0.4 * sin(o * 9.0)); return vec2(lineP(d, w, px), lineP(d - w * 1.8, w * 0.9, px)) * step(0.02, tip); }
  // Bead of a weld, laid by hand: x height across, y the ripples along it.
  float bead(float d, float along, float w) { return exp(-d * d / (w * w)) * (0.72 + 0.28 * sin(along * 210.0)); }
`;

/** The hull below the deck. P.z is the way along her skin and P.y the height; vT points along the skin and vO out of it. */
export const HULL = `
  float s = P.z, y = P.y; vec2 q = vec2(s + (W.x > 0.0 ? 0.0 : 43.7), y); vec3 T = normalize(vT), O = normalize(vO); float px = length(fwidth(q)) * 0.7 + 1e-5, near = smoothstep(0.03, 0.006, px);
  float n0 = N1(q * 0.0131 + 0.7), n1 = N1(q * 0.043), n2 = N1(vec2(q.x * 0.8, y * 0.07)), n4 = N1(q * 0.37), n5 = N1(q * 1.7 + 0.2), nv = N1(vec2(q.x * 0.21, y * 0.018) + 0.4);
  float row = floor(y / 1.9), butt = every(q.x + row * 3.1, 7.6), lap = every(y, 1.9), cell = floor((q.x + row * 3.1) / 7.6 + 0.5);
  vec3 rustPic = texture2D(pRustC, q * 0.45).rgb * 1.5, pA = texture2D(pPeel, q * 0.31).rgb, pB = texture2D(pPeel, vec2(-q.x, q.y) * 0.113 + 0.37).rgb; float fa = flaked(pA), fb = flaked(pB);
  float bow = smoothstep(1.0, -6.0, s), edge = 2.35 + (n4 - 0.5) * 0.05, belt = smoothstep(3.4 + bow * 2.0, 0.6, y + (n1 - 0.5) * 3.0 + (n0 - 0.5) * 2.0);
  // The top coat: red that sun and salt have turned chalky, plate by plate, with patches rolled over old damage.
  float fresh = luck(vec2(row, cell)); albedo *= (0.6 + 0.5 * n1) * mix(0.8, 1.12, fresh);
  albedo = mix(albedo, vec3(0.34, 0.15, 0.115) * (0.75 + 0.5 * n1), 0.5 * smoothstep(0.42, 0.66, nv * 0.65 + n0 * 0.35));
  vec2 pc = floor(q / vec2(3.7, 1.27)), pf = fract(q / vec2(3.7, 1.27)) + (n4 - 0.5) * 0.05; float roll = step(luck(pc + 9.0), 0.16) * smoothstep(0.12, 0.135, pf.x) * smoothstep(0.95, 0.93, pf.x) * smoothstep(0.2, 0.22, pf.y) * smoothstep(0.86, 0.84, pf.y); albedo = mix(albedo, vec3(0.15, 0.036, 0.026) * (0.8 + 0.5 * n5), roll * 0.8);
  // Below the ice line she is black; the line itself is a painted stripe, worn off in places.
  float tar = smoothstep(edge + px, edge - px, y); albedo = mix(albedo, vec3(0.026, 0.028, 0.031) * (0.55 + 0.9 * n1 + 0.3 * n5), tar); albedo = mix(albedo, vec3(0.5, 0.48, 0.43) * (0.6 + 0.6 * n1), lineP(y - edge - 0.07, 0.07, px) * smoothstep(0.6, 0.46, n1 * 0.4 + n4 * 0.6) * 0.85);
  // Where the paint has gone: along welds, in the belt, in fields that grow from old wounds.
  float field = smoothstep(0.5, 0.7, n0 * 0.45 + n1 * 0.55), wound = belt * 0.5 + field * 0.5 + exp(-lap * 9.0) * (0.2 + 0.4 * n2) + exp(-butt * 9.0) * 0.3 * n4 + bow * 0.12 + (n4 - 0.5) * 0.7;
  float gone = max(fa * smoothstep(0.42, 0.62, wound), fb * smoothstep(0.62, 0.85, wound)), lip = clamp(max(fa * smoothstep(0.3, 0.5, wound), fb * smoothstep(0.5, 0.72, wound)) - gone, 0.0, 1.0);
  albedo = mix(albedo, vec3(0.2, 0.16, 0.13) * (0.7 + 0.6 * n5), lip * 0.35);
  vec3 rusty = mix(rustPic, vec3(0.115, 0.034, 0.013), 0.45) * (0.55 + 0.8 * n4); albedo = mix(albedo, rusty, gone); rough = mix(rough, 0.92, gone); metal *= 1.0 - gone;
  vec2 pn = texture2D(pPeelN, q * 0.31).xy * 2.0 - 1.0; pLean = mix(pLean, vec3(0.0, pn.y, pn.x) * 1.3, max(gone, lip) * 0.9);
  // Ice has ground the belt down to steel that shines and blooms with fresh rust.
  float bare = belt * smoothstep(0.52, 0.66, n4 * 0.42 + N1(q * vec2(0.11, 0.23) + 0.6) * 0.58 + belt * 0.1) * (1.0 - fa * 0.8);
  vec3 bright = vec3(0.24, 0.245, 0.245) * (0.6 + 0.7 * N1(vec2(q.x * 0.35, y * 4.1))); bright = mix(bright, vec3(0.2, 0.085, 0.035), smoothstep(0.45, 0.7, n1 * 0.5 + n5 * 0.5) * 0.7);
  albedo = mix(albedo, bright, bare * 0.8); metal = mix(metal, 0.7, bare * 0.8); rough = mix(rough, 0.36 + 0.3 * n5, bare);
  // Grooves of single floes: rare and long, denser towards the ice.
  float low = smoothstep(6.5, 0.5, y) * (0.5 + 0.5 * bow); vec2 cut = scratch(q, 0.05, 0.62, 3.4, 0.011, 0.12 + low * 0.16, px) + scratch(q, -0.09, 0.9, 5.2, 0.015, 0.06 + low * 0.14, px) + scratch(q, 0.2, 1.5, 1.9, 0.008, 0.08 + low * 0.05, px) + scratch(q + 3.3, -0.03, 0.21, 1.3, 0.004, low * 0.2, px); cut = min(cut, 1.0) * (1.0 - bare * 0.5);
  albedo = mix(albedo, mix(vec3(0.3, 0.3, 0.29), rusty * 1.2, smoothstep(0.35, 0.6, n4)), cut.x * 0.85); metal = mix(metal, 0.5, cut.x); pLean.y += (cut.y - cut.x * 0.6) * 0.6 * near;
  // Water from the scuppers, the ports, the anchor and out of every lap carries rust down.
  float run = runs(q, every(s, 7.0), 8.45 - y, 0.34, 2.2 + 4.5 * luck(vec2(floor(s / 7.0 + 0.5), 3.0))) + runs(q, every(s - 3.0, 6.0), 5.14 - y, 0.27, 0.9 + 1.7 * luck(vec2(floor((s - 3.0) / 6.0 + 0.5), 8.0))) * 0.8 + smoothstep(8.2, 8.95, y) * smoothstep(0.42, 0.62, n4) * 0.5;
  run += (s < -3.2 && s > -7.4 ? runs(q, max(abs(s + 5.3) - 0.6, 0.0) * 0.5, 4.75 - y, 0.35, 4.6) * 1.3 : 0.0) + smoothstep(0.36, 0.6, n2) * exp(-fract(1.0 - y / 1.9) * 3.0) * smoothstep(0.48, 0.66, n1) * 0.8;
  run = clamp(run, 0.0, 1.0) * (0.55 + 0.45 * n5); albedo = mix(albedo, vec3(0.15, 0.05, 0.018), run * 0.8); rough = mix(rough, 0.85, run * 0.7); metal *= 1.0 - run;
  // Dried salt in pale veils, soot above, rime where spray has frozen on.
  float salt = smoothstep(0.52, 0.74, N1(vec2(q.x * 0.55, y * 0.03) + 0.15) * 0.7 + n4 * 0.3) * smoothstep(8.8, 5.0, y); albedo = mix(albedo, vec3(0.42, 0.43, 0.43), salt * 0.2); albedo *= 1.0 - 0.3 * smoothstep(0.5, 0.75, n2) * smoothstep(3.0, 8.0, y);
  float rime = smoothstep(0.5, 1.0, smoothstep(2.9 + bow * 1.2, 0.1, y) * 0.8 + (n1 - 0.5) * 1.0 + (n4 - 0.5) * 0.4 + (n5 - 0.5) * 0.25 + 0.04), grit = texture2D(pNoise, q * 3.1).b;
  rime = max(rime * (0.45 + 0.55 * smoothstep(0.3, 0.6, n5 + grit * 0.2)), smoothstep(0.05, 0.0, lap) * step(fract(y / 1.9), 0.5) * smoothstep(0.45, 0.6, n4) * 0.7);
  albedo = mix(albedo, vec3(0.5, 0.57, 0.63) * (0.8 + 0.3 * grit), rime * 0.62); metal *= 1.0 - rime; rough = mix(rough, 0.75, rime); pLean *= 1.0 - rime * 0.7; pLean.yz += (vec2(N1(q * 0.9), N1(q * 0.9 + 0.5)) - 0.5) * rime * 0.5;
  // Welds: beads along the laps and butts.
  float hy = every(y, 1.9) , side2 = sign(fract(y / 1.9 + 0.5) - 0.5), bx = fract((q.x + row * 3.1) / 7.6 + 0.5) - 0.5; pLean.y += side2 * bead(hy, q.x, 0.016) * hy * 46.0 * near; pLean.z += sign(bx) * bead(butt, y, 0.014) * butt * 46.0 * near;
  albedo *= 1.0 - 0.55 * max(lineP(hy, 0.02, px), lineP(butt, 0.013, px) * 0.75);

  pLean = T * pLean.z + vec3(0.0, pLean.y, 0.0); glow = albedo * (wash(W, O) * 0.8 + cones(W));`;

const SIDE = `
  float s = aN.x > aN.z ? P.z : P.x, y = P.y; vec3 along = aN.x > aN.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); vec2 q = vec2(s + (aN.x > aN.z ? sign(N.x) * 17.0 : sign(N.z) * 31.0), y); float px = length(fwidth(q)) * 0.7 + 1e-5, near = smoothstep(0.03, 0.006, px);
  float n0 = N1(q * 0.017 + 0.2), n1 = N1(q * 0.043), n2 = N1(vec2(q.x * 0.8, y * 0.07)), n4 = N1(q * 0.37), n5 = N1(q * 1.7);`;

/** The bridge building: off-white. What runs down it starts at real things: windows, bolts, pipes and gutters mark uGrime (see Grime). */
export const HOUSE = `${SIDE}
  if (N.y > 0.6) { float t = N1(P.xz * 0.31), k = N1(P.xz * 0.05 + 0.3); albedo = mix(vec3(0.045, 0.085, 0.07), vec3(0.15, 0.06, 0.035), smoothstep(0.52, 0.66, t * 0.6 + grain * 0.4)); albedo *= 1.0 - 0.5 * max(lineAt(every(P.x, 2.4), 0.012), lineAt(every(P.z, 3.0), 0.012)); float warm = smoothstep(7.5, 2.0, length(W.xz - vec2(0.0, 62.0))) * step(20.5, W.y); albedo *= 1.0 - 0.7 * warm;
    float path = W.y < 18.0 ? exp(-pow((W.x + 0.35 * sin(W.z * 1.3)) / 0.75, 2.0)) : 0.0, base = S1(P.xz * 0.16 + 0.3) * 0.7 + t * 0.12 + N1(P.xz * 1.9) * 0.14 + smoothstep(1.5, 4.0, abs(W.x)) * 0.06, lies = smoothstep(0.42, 0.56, base - warm * 0.4 - path * 0.16 + 0.03); albedo = mix(albedo, vec3(0.66, 0.73, 0.8) * (0.85 + 0.25 * t), lies); rough = mix(rough, 0.95, lies); metal *= 1.0 - lies; pLean = mix(pLean, vec3(t - 0.5, 0.0, n4 - 0.5) * 0.8, lies); }
  else {
    vec2 g = aN.x > aN.z ? vec2((P.z - 46.0) / 36.571, (N.x < 0.0 ? 0.0 : 0.328125) + (P.y - 9.0) / 36.571) : vec2((P.x + 7.0) / 36.571 + (N.z < 0.0 ? 0.0 : 0.390625), 0.65625 + (P.y - 9.0) / 36.571);
    vec3 grime = W.x > 7.2 || W.x < -7.2 || W.y > 21.0 ? vec3(0.0) : texture2D(uGrime, g).rgb;
    float deckY = y < 12.0 ? 12.0 : y < 14.6 ? 14.6 : y < 17.0 ? 17.0 : 21.0, floorY = y < 12.0 ? 9.0 : y < 14.6 ? 12.0 : y < 17.0 ? 14.6 : 17.0, below = deckY - y;
    vec2 plate = vec2(floor((q.x + deckY * 2.3) / 3.1), deckY); float buttX = every(q.x + deckY * 2.3 + 1.55, 3.1), midY = abs(y - floorY - 1.35);
    // Thin plates have sunk between their stiffeners, each a little differently.
    float sink = 0.35 + 0.65 * N1(floor(q / 0.6) * 0.137); pLean += along * sin(q.x * 10.472) * 0.05 * sink + vec3(0.0, sin((y - floorY) * 4.6) * 0.045 * sink, 0.0) + (along * (N1(q * 0.23) - 0.5) + vec3(0.0, N1(q * 0.23 + 0.5) - 0.5, 0.0)) * 0.1;
    // Coats of different years.
    albedo *= mix(0.86, 1.04, luck(plate)) * (0.8 + 0.3 * n1); albedo = mix(albedo, albedo * vec3(0.9, 0.84, 0.72), smoothstep(0.42, 0.62, n0 * 0.6 + n1 * 0.4) * 0.8);
    vec2 pc = floor(q / vec2(1.9, 1.1)), pf = fract(q / vec2(1.9, 1.1)) + (n5 - 0.5) * 0.03; float roll = step(luck(pc), 0.14) * smoothstep(0.1, 0.12, pf.x) * smoothstep(0.8, 0.78, pf.x) * smoothstep(0.2, 0.22, pf.y) * smoothstep(0.9, 0.88, pf.y); albedo = mix(albedo, vec3(0.62, 0.62, 0.58), roll * 0.55);
    vec3 pA = texture2D(pPeel, q * 0.43).rgb, pB = texture2D(pPeel, vec2(-q.x, q.y) * 0.19 + 0.3).rgb; float fa = flaked(pA), fb = flaked(pB), foot = smoothstep(floorY + 0.55, floorY + 0.02, y);
    float wound = foot * 0.36 + (y < 9.6 ? 0.16 : 0.0) + smoothstep(0.55, 0.7, n0 * 0.4 + n1 * 0.6) * 0.4 + grime.r * 0.5 + exp(-buttX * 14.0) * 0.15 + (n4 - 0.5) * 0.45, gone = max(fa * smoothstep(0.42, 0.62, wound), fb * smoothstep(0.62, 0.85, wound));
    float thread = N1(vec2(q.x * 2.6, y * 0.09)) * 0.6 + n5 * 0.4;
    albedo *= mix(vec3(1.0), vec3(0.36, 0.34, 0.31), clamp(grime.g * (0.45 + 0.9 * thread), 0.0, 1.0)); albedo *= mix(vec3(1.0), vec3(0.6, 0.58, 0.52), smoothstep(0.45, 0.75, n2) * 0.45);
    float run = clamp(grime.r * smoothstep(0.24, 0.6, thread + grime.r * 0.25) * 1.25, 0.0, 1.0); albedo = mix(albedo, mix(vec3(0.3, 0.13, 0.05), vec3(0.11, 0.035, 0.014), grime.r), run * 0.85); rough = mix(rough, 0.85, run);
    albedo = mix(albedo, mix(texture2D(pRustC, q * 0.5).rgb * 1.2, vec3(0.12, 0.036, 0.014), 0.5), gone * 0.9); rough = mix(rough, 0.93, gone); metal *= 1.0 - gone; vec2 pn = texture2D(pPeelN, q * 0.43).xy * 2.0 - 1.0; pLean += (along * pn.x + vec3(0.0, pn.y, 0.0)) * gone;
    // Welds, the shade under each deck, and rime: thick on the side where the wind comes from.
    pLean += along * sign(fract((q.x + deckY * 2.3 + 1.55) / 3.1 + 0.5) - 0.5) * bead(buttX, y, 0.012) * buttX * 40.0 * near; albedo *= 1.0 - 0.3 * lineP(buttX, 0.012, px) - 0.22 * lineP(midY, 0.01, px);
    shade *= 0.72 + 0.28 * smoothstep(0.0, 0.7, below);
    float lee = aN.x > aN.z ? (N.x < 0.0 ? 1.0 : 0.25) : N.z < 0.0 ? 0.55 : 0.2, grit = texture2D(pNoise, q * 3.1).b, rime = smoothstep(0.52, 0.72, lee * 0.34 + foot * 0.22 + grime.b * 0.7 + (n1 - 0.5) * 0.9 + (n4 - 0.5) * 0.8 + (n5 - 0.5) * 0.5 + 0.12);
    albedo = mix(albedo, vec3(0.62, 0.69, 0.76) * (0.86 + 0.24 * grit), rime * 0.85); rough = mix(rough, 0.82, rime); metal *= 1.0 - rime; pLean += (along * (N1(q * 0.9) - 0.5) + vec3(0.0, N1(q * 0.9 + 0.5) - 0.5, 0.0)) * rime * 0.8;
    if (abs(W.x) < 6.5 && W.z > 46.05 && W.z < 49.0) albedo *= 0.6;
  }
  glow = albedo * wash(W, N);`;

/** Deck paint with grit in it, trodden through to primer and steel; frozen puddles; snow in the lee of what stands on it. The wind blows along +X. */
export const DECK = `
  vec2 p = P.xz; float px = length(fwidth(p)) * 0.7 + 1e-5, near = smoothstep(0.03, 0.006, px);
  float n0 = N1(p * 0.0137 + 0.6), n1 = N1(p * 0.041), n2 = N1(p * 0.19 + 0.4), n4 = N1(p * 0.83), n5 = N1(p * 2.9), grit = texture2D(pNoise, p * 9.0).b, grit2 = texture2D(pNoise, p * 4.3).b;
  float lane3 = floor((p.x + 0.75) / 3.0), sx = every(p.x - 0.75, 3.0), oz = p.y + lane3 * 2.3, sz = every(oz, 7.5), seam = max(lineP(sx, 0.012, px), lineP(sz, 0.012, px)); vec2 plate = vec2(floor((p.x - 0.75) / 3.0 + 0.5), floor(oz / 7.5 + 0.5));
  // Each plate has settled a little between the beams, so its shine breaks at every weld.
  pLean = vec3(sin(p.x * 10.472) * 0.03 + (luck(plate) - 0.5) * 0.03, 0.0, sin(p.y * 4.2) * 0.02 + (luck(plate + 4.0) - 0.5) * 0.03) + vec3(grit - 0.5, 0.0, grit2 - 0.5) * 0.55 * near;
  albedo *= (0.55 + 0.6 * n1) * (0.72 + 0.3 * n2) * (0.82 + 0.36 * grit) * mix(0.78, 1.16, luck(plate)); albedo = mix(albedo, vec3(dot(albedo, vec3(0.45))) * vec3(1.0, 1.02, 1.0), 0.45 * smoothstep(0.35, 0.65, n0 * 0.5 + n2 * 0.5)); rough = 0.8 + 0.15 * n4;
  float lane = lineP(abs(p.x) - 4.75, 0.06, px) * step(3.0, p.y) * step(p.y, 38.6), hatch = max(abs(p.x) - 4.0, abs(p.y - 27.0) - 5.0);
  float band = step(0.36, hatch) * step(hatch, 0.95), stripes = band * step(0.5, fract((p.x + p.y) * 0.8));
  float left = smoothstep(0.62, 0.5, n4 * 0.5 + n2 * 0.3 + n5 * 0.2); albedo = mix(albedo, vec3(0.44, 0.27, 0.04) * (0.6 + 0.6 * n2), max(lane, stripes) * left * 0.9); if (band > 0.5 && stripes < 0.5) albedo *= mix(1.0, 0.35, left);
  // Boots and chains have worn it through, most along the ways that people take.
  float walk = exp(-pow((abs(p.x) - 4.3 - 0.4 * sin(p.y * 0.23)) / 0.8, 2.0)) + exp(-pow((p.x - 0.9 * sin(p.y * 0.4)) / 0.8, 2.0)) * step(p.y, 16.0) + smoothstep(1.7, 0.3, hatch) * step(0.0, hatch) + exp(-pow((p.y - 44.4 - 0.3 * sin(p.x * 0.5)) / 0.7, 2.0)); walk = min(walk, 1.0);
  vec3 pA = texture2D(pPeel, p * 0.37).rgb, pB = texture2D(pPeel, p.yx * 0.14 + 0.2).rgb; float fa = flaked(pA), fb = flaked(pB), use = walk * 0.24 + n2 * 0.4 + n1 * 0.3 + n4 * 0.2 + exp(-min(sx, sz) * 12.0) * 0.12;
  float thin = smoothstep(0.56, 0.8, use), gone = max(fa * smoothstep(0.64, 0.8, use), fb * smoothstep(0.78, 0.92, use));
  albedo = mix(albedo, vec3(0.13, 0.058, 0.042) * (0.6 + 0.7 * n4), thin * 0.5); vec3 rusty = mix(texture2D(pRustC, p * 0.5).rgb, vec3(0.1, 0.034, 0.015), 0.5) * (0.6 + 0.7 * n4), polished = vec3(0.19, 0.19, 0.185) * (0.6 + 0.8 * n5);
  float shine = walk * smoothstep(0.4, 0.65, n4 * 0.6 + n5 * 0.4); albedo = mix(albedo, mix(rusty, polished, shine * 0.8), gone * 0.92); metal = mix(metal, 0.6 * shine, gone); rough = mix(rough, mix(0.93, 0.45, shine), gone); vec2 pn = texture2D(pPeelN, p * 0.37).xy * 2.0 - 1.0; pLean += vec3(pn.x, 0.0, pn.y) * gone * 0.8;
  vec2 drag = scratch(p, 1.2, 1.7, 2.6, 0.008, 0.2, px) + scratch(p, 0.2, 1.3, 1.6, 0.006, 0.18, px); albedo = mix(albedo, vec3(0.26, 0.24, 0.22), min(drag.x, 1.0) * 0.6);
  // Welds stand up from the deck and hold rust.
  albedo = mix(albedo, rusty, max(seam, smoothstep(8.72, 8.98, abs(p.x)) * n4) * 0.75); pLean += (vec3(sign(fract((p.x - 0.75) / 3.0 + 0.5) - 0.5) * bead(sx, p.y, 0.014) * sx, 0.0, 0.0) + vec3(0.0, 0.0, sign(fract(oz / 7.5 + 0.5) - 0.5) * bead(sz, p.x, 0.014) * sz)) * 48.0 * near;
  // Water that lay in the hollows of the plates and froze: black, smooth, with a white rim and cracks.
  float pool = S1(p * 0.063 + 0.71) * 0.6 + S1(p * 0.15 + 0.1) * 0.4 + (n2 - 0.5) * 0.03, wet = smoothstep(0.545, 0.605, pool + (n4 - 0.5) * 0.03), rim = smoothstep(0.52, 0.57, pool) * smoothstep(0.62, 0.57, pool) * (0.3 + 0.7 * n4), crackd = smoothstep(0.8, 1.0, texture2D(pNoise, p * 0.13 + S1(p * 0.4) * 0.05).g);
  albedo = mix(albedo, albedo * 0.4 + vec3(0.008, 0.014, 0.018), wet * 0.85); albedo = mix(albedo, vec3(0.3, 0.37, 0.42), wet * crackd * 0.35 + rim * 0.16 * (0.5 + 0.5 * grit)); rough = mix(rough, 0.1 + crackd * 0.25 + 0.14 * n4, wet); metal *= 1.0 - wet; pLean = mix(pLean, vec3(S1(p * 0.21) - 0.5, 0.0, S1(p * 0.21 + 0.5) - 0.5) * 0.08, wet * 0.92);
  const vec4 STANDS[9] = vec4[9](vec4(-8.0, -5.4, 15.0, 21.0), vec4(5.4, 8.0, 26.0, 32.0), vec4(-2.5, 3.5, 16.5, 19.5), vec4(-8.0, -5.4, 25.0, 31.0), vec4(-7.0, -1.0, 39.2, 42.2), vec4(-7.0, 7.0, 46.0, 70.0), vec4(-0.4, 0.4, 5.6, 6.4), vec4(-8.75, -8.25, 9.55, 10.05), vec4(-1.5, 1.5, 34.0, 37.0));
  float drift = 0.0, close = 0.0; for (int i = 0; i < 9; i++) { vec4 b = STANDS[i]; vec2 h = vec2(b.y - b.x, b.w - b.z) * 0.5, c = vec2(b.x + b.y, b.z + b.w) * 0.5; float d = length(max(abs(p - c - vec2(0.55, 0.0)) - h, 0.0)), e = length(max(abs(p - c) - h, 0.0)); drift = max(drift, exp(-d * (1.3 - 0.5 * min(1.0, h.x * 0.4)))); close = max(close, exp(-e * 2.6)); }
  albedo *= 1.0 - close * 0.4;
  // Snow: tongues that the wind has drawn out, swept thin where people walk, trodden to ice with prints in it.
  float dust = S1(vec2(p.x * 0.05 + 0.1, p.y * 0.19)) * 0.75 + N1(vec2(p.x * 0.09, p.y * 0.4)) * 0.25, depth = drift * 0.62 + dust * 0.46 + S1(p * 0.041) * 0.26 + n4 * 0.08 + n5 * 0.05 + smoothstep(7.4, 9.0, p.x) * 0.14 + smoothstep(9.0, -6.0, p.y) * 0.18 - walk * 0.13 - smoothstep(1.2, 0.2, hatch) * 0.1;
  float lies = smoothstep(0.545, 0.63, depth) * step(0.0, hatch), film = smoothstep(0.34, 0.62, depth + (grit2 - 0.5) * 0.16) * step(0.0, hatch), trod = lies * smoothstep(0.35, 0.8, walk);
  vec2 way = vec2(p.x - (abs(p.x) > 2.6 ? sign(p.x) * (4.3 + 0.4 * sin(p.y * 0.23)) : 0.9 * sin(p.y * 0.4)), p.y); float stepN = floor(way.y / 0.72), odd = mod(stepN, 2.0) * 2.0 - 1.0; vec2 foot = vec2(way.x - odd * 0.17 - (luck(vec2(stepN, 2.0)) - 0.5) * 0.3, (fract(way.y / 0.72) - 0.5) * 0.72); float sole = min(length(foot * vec2(1.0, 0.55) - vec2(0.0, 0.05)) - 0.062, length(foot * vec2(1.0, 0.9) + vec2(0.0, 0.12)) - 0.047), prints = smoothstep(0.012, -0.012, sole) * step(luck(vec2(stepN, floor(p.x / 3.0))), 0.8);
  albedo = mix(albedo, vec3(0.42, 0.48, 0.53), film * 0.46 * (0.35 + 0.65 * grit)); rough = mix(rough, 0.8, film * 0.6);
  albedo = mix(albedo, mix(vec3(0.62, 0.69, 0.77) * (0.84 + 0.26 * n4), vec3(0.4, 0.45, 0.49) * (0.7 + 0.5 * n4), trod * 0.75), lies); albedo = mix(albedo, albedo * 0.62, prints * lies * 0.8); rough = mix(rough, mix(0.94, 0.6, trod), lies); metal *= 1.0 - lies;
  float eps = 0.05; vec2 hill = vec2(N1((p + vec2(eps, 0.0)) * 0.83) - n4, N1((p + vec2(0.0, eps)) * 0.83) - n4) / eps; pLean = mix(pLean, vec3(-hill.x, 0.0, -hill.y) * 0.07 + vec3(n5 - 0.5, 0.0, N1(p * 2.9 + 0.5) - 0.5) * 0.35, lies * 0.9); float bank = lies * (1.0 - lies) * 4.0; shade = mix(shade, 1.0, lies) * (1.0 - bank * 0.15);
  glow = albedo * wash(W, vec3(0.0, 1.0, 0.0));`;

/** Fittings: the same worn paint on everything small, with rust in patches and where water stays, and frost on top. */
export const PARTS = `
  vec2 at = aN.y > 0.6 ? P.xz : aN.x > aN.z ? P.zy : P.xy; bool flat_ = aN.y > 0.6;
  float n4 = N1(at * 0.33), n5 = N1(at * (flat_ ? vec2(0.9) : vec2(1.1, 0.13))), n6 = N1(at * 2.3); vec3 pA = texture2D(pPeel, at * 0.61).rgb;
  albedo *= 0.72 + 0.5 * n5; float rust = flaked(pA) * smoothstep(0.52, 0.7, n4 * 0.62 + n5 * 0.42 + (flat_ && N.y > 0.0 ? 0.06 : 0.0)); albedo = mix(albedo, mix(texture2D(pRustC, at * 0.7).rgb * 1.1, vec3(0.13, 0.042, 0.016), 0.5) * (0.6 + n5), rust * 0.85); rough = mix(rough, 0.92, rust); metal *= 1.0 - rust;
  albedo *= mix(vec3(1.0), vec3(0.42, 0.33, 0.26), smoothstep(0.52, 0.74, n5) * (flat_ ? 0.2 : 0.55));
  float rime = smoothstep(0.5, 0.8, N.y * 0.55 + (n6 - 0.5) * 0.9 + (n4 - 0.5) * 0.7 - 0.02 - N.x * 0.16); albedo = mix(albedo, vec3(0.6, 0.67, 0.74), rime * 0.75); rough = mix(rough, 0.85, rime); metal *= 1.0 - rime;
  glow = albedo * wash(W, N);`;
export const STRIPES = `float worn0 = N1(vec2(P.x + P.z, P.y) * 0.6); if (W.y < 10.7 && fract((W.y + P.x + P.z) * 1.1) < 0.5 && worn0 < 0.6) albedo = mix(vec3(0.02), albedo, 0.12); ${PARTS}`;
