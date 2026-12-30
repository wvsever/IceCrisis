import { DirectionalLight, Frustum, Matrix4, OrthographicCamera, ShaderChunk, ShaderLib, Vector2, Vector3, Vector4, type DirectionalLightShadow, type Light, type Texture } from 'three';

/** How many lamps shine at a time. */
export const LAMPS = 8;
/** Half the width in metres of each part of the sun's shadow. The first is the only one with low graphics. */
const WIDE = [30, 7.5, 115] as const, TILE = 2048, DEEP = 300;

/** What the light of the whole picture shares: every standard material and all particles read it. Its values change in place. */
export const SHARE = {
  /** R: how open to the sky's light each point of the picture is; G: its distance in metres along the line of sight. */
  ao: null as Texture | null,
  size: new Vector2(1, 1),
  /** 1 with low graphics. */
  lite: 0,
  /** From the world to each part of the sun's shadow. */
  cascade: WIDE.map(() => new Matrix4()),
  toSun: new Vector3(0, 1, 0),
  prints: null as Texture | null,
  /** Middle x and z, width of the map of prints in metres. */
  printAt: new Vector3(0, 0, 1),
};

const STRUCT = /* glsl */`
struct LightShare { sampler2D ao; vec2 size; float lite; mat4 cascade[3]; vec3 toSun; sampler2D prints; vec3 printAt; };
uniform LightShare lightShare;`;

/** For the shaders of particles and beams: `float softly(float metres)` is 0 where a surface touches them and 1 where it is `metres` behind. Needs `varying float vSoftZ`, the distance along the line of sight (minus z in view space), and `uniforms: { lightShare: { value: SHARE } }`. */
export const SOFT = /* glsl */`${STRUCT}
varying float vSoftZ;
float softly(float metres) { return lightShare.lite > 0.5 ? 1.0 : clamp((texture2D(lightShare.ao, gl_FragCoord.xy / lightShare.size).g - vSoftZ) / metres, 0.0, 1.0); }`;
export { STRUCT as LIGHT_SHARE };

/** Which parts of the shadow exist and where they lie in its picture. */
export const SUN_TILE = 'vec2 sunTile(int k, vec2 uv) { return (uv + vec2(k == 1 ? 1.0 : 0.0, k == 2 ? 1.0 : 0.0)) * 0.5; }';

const NOISE = /* glsl */`
float lightGrain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 lightDisk(int n, float count, float turn) { float r = sqrt((float(n) + 0.5) / count), a = float(n) * 2.3999632 + turn; return vec2(cos(a), sin(a)) * r; }`;

const SHADOW = /* glsl */`
#if defined(STANDARD) && NUM_DIR_LIGHT_SHADOWS > 0
${SUN_TILE}
// How much of four neighbouring points of the map the sun reaches, mixed smoothly.
float sunNear(sampler2D map, int k, vec2 uv, float z) {
  vec2 q = sunTile(k, clamp(uv, 0.002, 0.998)) * ${TILE * 2}.0 - 0.5, f = fract(q); ivec2 i = ivec2(floor(q));
  return mix(mix(step(z, texelFetch(map, i, 0).r), step(z, texelFetch(map, i + ivec2(1, 0), 0).r), f.x), mix(step(z, texelFetch(map, i + ivec2(0, 1), 0).r), step(z, texelFetch(map, i + 1, 0).r), f.x), f.y); }
float sunPart(sampler2D map, int k, vec3 at, vec3 out_, float turn) {
  float wide = k == 0 ? ${WIDE[0] * 2}.0 : k == 1 ? ${WIDE[1] * 2}.0 : ${WIDE[2] * 2}.0, texel = wide / ${TILE}.0;
  float lean = clamp(1.0 - dot(out_, lightShare.toSun), 0.0, 1.0);
  vec3 p = (lightShare.cascade[k] * vec4(at + out_ * texel * (0.8 + lean * 2.2), 1.0)).xyz; p.z -= (0.012 + texel * 0.6) / ${DEEP}.0;
  if (lightShare.lite > 0.5) { float s = 0.0; for (int n = 0; n < 4; n++) s += sunNear(map, k, p.xy + lightDisk(n, 4.0, turn) * texel * 1.6 / wide, p.z); return s * 0.25; }
  float blur = texel * 1.3;
  if (k < 2) { // The further the thing that throws the shadow, the softer its edge.
    float far = 0.0, hits = 0.0, reach = 0.24 / wide;
    for (int n = 0; n < 12; n++) { float d = textureLod(map, sunTile(k, clamp(p.xy + lightDisk(n, 12.0, turn) * reach, 0.002, 0.998)), 0.0).r; if (d < p.z) { far += p.z - d; hits += 1.0; } }
    if (hits < 0.5) return 1.0;
    blur = clamp(far / hits * ${DEEP}.0 * 0.02, texel * 1.3, 0.24);
  }
  float s = 0.0; int count = k < 2 ? 28 : 10; for (int n = 0; n < count; n++) s += sunNear(map, k, p.xy + lightDisk(n, float(count), turn) * blur / wide, p.z);
  return s / float(count); }
float sunShade(sampler2D map, vec3 at, vec3 out_) {
  float turn = lightGrain(gl_FragCoord.xy) * 6.2832; vec2 a = abs((lightShare.cascade[0] * vec4(at, 1.0)).xy * 2.0 - 1.0), b = abs((lightShare.cascade[1] * vec4(at, 1.0)).xy * 2.0 - 1.0), c = abs((lightShare.cascade[2] * vec4(at, 1.0)).xy * 2.0 - 1.0);
  float ea = max(a.x, a.y), eb = max(b.x, b.y), ec = max(c.x, c.y);
  if (lightShare.lite > 0.5) return ea < 0.98 ? mix(sunPart(map, 0, at, out_, turn), 1.0, smoothstep(0.85, 0.98, ea)) : 1.0;
  if (eb < 0.84) return sunPart(map, 1, at, out_, turn);
  if (eb < 0.96) return mix(sunPart(map, 1, at, out_, turn), sunPart(map, 0, at, out_, turn), smoothstep(0.84, 0.96, eb));
  if (ea < 0.88) return sunPart(map, 0, at, out_, turn);
  if (ea < 0.98) return mix(sunPart(map, 0, at, out_, turn), sunPart(map, 2, at, out_, turn), smoothstep(0.88, 0.98, ea));
  return ec < 0.98 ? mix(sunPart(map, 2, at, out_, turn), 1.0, smoothstep(0.85, 0.98, ec)) : 1.0; }
#endif
#if defined(STANDARD) && NUM_POINT_LIGHT_SHADOWS > 0
// A lamp has a size, so its shadows are sharp at the feet of things and wide far from them.
float lampShade(samplerCube map, vec3 way, float near, float far) {
  float l = length(way), turn = lightGrain(gl_FragCoord.xy) * 6.2832, blocked = 0.0, hits = 0.0, lit = 0.0; if (l > far || l < near) return 1.0;
  vec3 d = way / l, t = normalize(cross(d, abs(d.x) > 0.7 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), b = cross(d, t); float slack = 0.02 + l * 0.012;
  #define LAMP_REACH(q) (near * far / (far - textureLod(map, q, 0.0).r * (far - near)) / max(max(abs(q.x), abs(q.y)), abs(q.z)))
  for (int n = 0; n < 8; n++) { vec2 o = lightDisk(n, 8.0, turn) * 0.035; vec3 q = normalize(d + t * o.x + b * o.y); float r = LAMP_REACH(q); if (r < l - slack) { blocked += r; hits += 1.0; } }
  if (hits < 0.5) return 1.0;
  blocked /= hits; float blur = clamp(0.11 * (l - blocked) / max(blocked, 0.2) / l, 0.004, 0.06);
  for (int n = 0; n < 14; n++) { vec2 o = lightDisk(n, 14.0, turn) * blur; vec3 q = normalize(d + t * o.x + b * o.y); lit += step(l - slack, LAMP_REACH(q)); }
  return lit / 14.0; }
#endif
`;

const PRINTS = /* glsl */`
#ifdef STANDARD
  vec3 lightW = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, lightN = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz); float printSun = 1.0;
  if (lightN.y > 0.6) { // Prints in the snow, and wet ones on steel.
    vec2 q = (lightW.xz - lightShare.printAt.xy) / lightShare.printAt.z + 0.5; vec2 edge = abs(q * 2.0 - 1.0);
    if (max(edge.x, edge.y) < 0.99) { vec4 s = texture2D(lightShare.prints, q);
      if (s.a > 0.01 && abs(s.b / s.a - lightW.y) < 0.3) {
        float bright = dot(material.diffuseColor, vec3(0.333)), snowy = smoothstep(0.24, 0.42, bright) * smoothstep(0.5, 0.75, material.roughness) * (1.0 - clamp(metalnessFactor * 2.0, 0.0, 1.0)), e = 1.0 / 2048.0;
        vec2 g = vec2(texture2D(lightShare.prints, q + vec2(e, 0.0)).r - texture2D(lightShare.prints, q - vec2(e, 0.0)).r, texture2D(lightShare.prints, q + vec2(0.0, e)).r - texture2D(lightShare.prints, q - vec2(0.0, e)).r) / (2.0 * e * lightShare.printAt.z);
        normal = normalize(normal - (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz * 1.1 * snowy);
        // The rim throws its own small shadow into the hollow.
        vec2 way = lightShare.toSun.xz / max(length(lightShare.toSun.xz), 0.05); float rise = lightShare.toSun.y / max(length(lightShare.toSun.xz), 0.05);
        for (int n = 1; n < 7; n++) { float r = float(n) * 0.016; printSun = min(printSun, 1.0 - smoothstep(0.0, 0.012, texture2D(lightShare.prints, q + way * r / lightShare.printAt.z).r - s.r - r * rise)); }
        printSun = mix(1.0, printSun, snowy); float deep = clamp(-s.r * 16.0, 0.0, 1.0) * snowy, film = s.g * (1.0 - snowy);
        material.diffuseColor *= mix(vec3(1.0), vec3(0.74, 0.81, 0.89), deep) * (1.0 - film * 0.5); material.diffuseContribution *= mix(vec3(1.0), vec3(0.74, 0.81, 0.89), deep) * (1.0 - film * 0.5);
        material.roughness = mix(material.roughness, 0.14, film * 0.85);
      } }
  }
  // How open this point is, taken only from places in the picture that belong to the same surface.
  float lightOpen = 1.0;
  if (lightShare.lite < 0.5) { float all = 0.0001, sum = 0.0001, z = vViewPosition.z, slack = 0.07 + z * 0.012; ivec2 px = ivec2(gl_FragCoord.xy), most = ivec2(lightShare.size) - 1;
    for (int n = 0; n < 5; n++) { vec2 s = texelFetch(lightShare.ao, clamp(px + (n == 0 ? ivec2(0) : n == 1 ? ivec2(1, 0) : n == 2 ? ivec2(-1, 0) : n == 3 ? ivec2(0, 1) : ivec2(0, -1)), ivec2(0), most), 0).rg; float w = (n == 0 ? 1.0 : 0.25) * max(0.0, 1.0 - abs(s.g - z) / slack); sum += s.r * w; all += w; }
    lightOpen = sum / all; }
#endif
`;

let done = false;
const swap = (chunk: keyof typeof ShaderChunk, from: string, to: string) => { if (!ShaderChunk[chunk].includes(from)) throw new Error(`three.js has changed: ${chunk}`); ShaderChunk[chunk] = ShaderChunk[chunk].replace(from, to); };
/** Teaches every standard material the shared shadows, hollows and prints. Runs once, before anything is drawn; the materials' own changes keep working. */
export function install() {
  if (done) return; done = true;
  for (const lib of [ShaderLib.physical, ShaderLib.standard]) (lib.uniforms as Record<string, unknown>).lightShare = { value: SHARE };
  ShaderChunk.lights_pars_begin = `#ifdef STANDARD\n${STRUCT}${NOISE}\n#endif\n${ShaderChunk.lights_pars_begin}`;
  // Light falls with the square of the distance, but a lamp is not a point: nothing burns out right beside it. Matches the old brightness at four metres.
  swap('lights_pars_begin', 'float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );', 'float distanceFalloff = 1.75 / ( lightDistance * lightDistance + 0.75 );');
  ShaderChunk.shadowmap_pars_fragment += SHADOW.replace('#if defined(STANDARD) && NUM_DIR', '#if defined(USE_SHADOWMAP) && defined(STANDARD) && NUM_DIR').replace('#if defined(STANDARD) && NUM_POINT', '#if defined(USE_SHADOWMAP) && defined(STANDARD) && NUM_POINT');
  swap('lights_fragment_begin', 'vec3 geometryNormal = normal;', `${PRINTS}\nvec3 geometryNormal = normal;`);
  swap('lights_fragment_begin', 'getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar )',
    '( pointLightShadow.shadowIntensity < 0.01 ? 1.0 : mix( 1.0, lampShade( pointShadowMap[ i ], vPointShadowCoord[ i ].xyz, pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ), pointLightShadow.shadowIntensity ) )');
  // Lamps that throw no shadow of their own still do not reach into corners. On fur they never drown its shading.
  swap('lights_fragment_begin', '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', `#ifdef STANDARD
    reflectedLight.directDiffuse *= mix( 0.45, 1.0, lightOpen ); reflectedLight.directSpecular *= mix( 0.3, 1.0, lightOpen );
    #ifdef FUR
      { float most = max( reflectedLight.directDiffuse.r, max( reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b ) ); reflectedLight.directDiffuse *= 0.82 * mix( 0.78, 1.0, smoothstep( 0.0, 0.85, dot( geometryNormal, geometryViewDir ) ) ) / ( 1.0 + most * 1.5 ); reflectedLight.directDiffuse = mix( vec3( dot( reflectedLight.directDiffuse, vec3( 0.333 ) ) ), reflectedLight.directDiffuse, 0.75 ); reflectedLight.directSpecular *= 0.25 / ( 1.0 + most * 2.0 ); }
    #endif
  #endif
  #if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )`);
  swap('lights_fragment_begin', 'getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )',
    'sunShade( directionalShadowMap[ i ], lightW, lightN ) * printSun * mix( 0.75, 1.0, lightOpen )');
  ShaderChunk.aomap_fragment += /* glsl */`
#ifdef STANDARD
  { vec3 tone = max( material.diffuseColor, vec3( 0.0 ) ), a = 2.0404 * tone - 0.3324, b = -4.7951 * tone + 0.6417, c = 2.7552 * tone + 0.6903; float o = lightOpen;
    // Light bounces between bright walls, so hollows in snow stay lighter than hollows in rust.
    reflectedLight.indirectDiffuse *= max( vec3( o ), ( ( o * a + b ) * o + c ) * o );
    reflectedLight.indirectSpecular *= saturate( pow( saturate( dot( geometryNormal, geometryViewDir ) ) + o, exp2( -16.0 * material.roughness - 1.0 ) ) - 1.0 + o );
  }
  #ifdef FUR
    reflectedLight.indirectDiffuse *= 1.3 * mix( 0.88, 1.0, smoothstep( 0.0, 0.8, dot( geometryNormal, geometryViewDir ) ) ); // Between the hairs at its edge fur is darker.
  #endif
#endif`;
}

/** three.js does not export this class. */
const Shadow = new DirectionalLight().shadow.constructor as new () => DirectionalLightShadow;
/** The sun's shadow in three parts that share one picture: sharp around her, and still there on the horizon. */
export class SunShadow extends Shadow {
  private readonly parts = WIDE.map((w) => { const c = new OrthographicCamera(-w, w, w, -w, 1, 1 + DEEP); c.updateProjectionMatrix(); return { camera: c, frustum: new Frustum(), world: new Matrix4() }; });
  private readonly half = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  /** Around whom the shadow is sharp, and which way the camera looks. */
  readonly focus = new Vector3(); readonly ahead = new Vector3();
  constructor(readonly toSun: () => Vector3) {
    super(); this.mapSize.set(TILE, TILE);
    const inner = this as unknown as { _frameExtents: Vector2; _viewportCount: number; _viewports: Vector4[] };
    inner._frameExtents.set(2, 2); inner._viewports = [new Vector4(0, 0, 1, 1), new Vector4(1, 0, 1, 1), new Vector4(0, 1, 1, 1)];
  }
  getViewportCount() { return SHARE.lite > 0.5 ? 1 : 3; }
  getCamera(n = 0): OrthographicCamera { return this.parts[n]!.camera; }
  getFrustum(n = 0): Frustum { return this.parts[n]!.frustum; }
  updateMatrices(_light: Light) {
    const sun = this.toSun(), right = new Vector3(), up = new Vector3(), back = new Vector3(), at = new Vector3(); SHARE.toSun.copy(sun);
    this.parts.forEach(({ camera, frustum, world }, n) => {
      const texel = (WIDE[n]! * 2) / TILE; at.copy(this.focus).addScaledVector(this.ahead, [12, 2.6, 60][n]!);
      camera.position.copy(sun); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(right, up, back);
      // Whole steps of the map, so that edges stand still while she walks.
      const x = Math.round(at.dot(right) / texel) * texel, y = Math.round(at.dot(up) / texel) * texel, z = Math.round(at.dot(back)) + 150;
      camera.position.set(0, 0, 0).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(back, z); camera.updateMatrixWorld();
      world.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(world);
      SHARE.cascade[n]!.multiplyMatrices(this.half, world);
    });
    this.matrix.copy(SHARE.cascade[0]!);
  }
}
export function sharpen(sun: DirectionalLight, toSun: () => Vector3): SunShadow { const s = new SunShadow(toSun); sun.shadow.dispose(); sun.shadow = s; sun.castShadow = true; return s; }
