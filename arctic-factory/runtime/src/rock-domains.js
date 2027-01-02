// AFR-07: coherent formation-scale colour variation in exposed terrain, in linear RGB.
// The input fields already exist in the rock shader; no new textures or geometry.
export const ROCK_DOMAINS = Object.freeze({
  dark: Object.freeze([0.66, 0.71, 0.77]),
  light: Object.freeze([1.30, 1.23, 1.12]),
  transition: Object.freeze([0.30, 0.70]),
  regionalWeight: 0.65,
  formationWeight: 0.35,
  beddingWeight: 0.16,
  talusRetention: 0.40,
});

// Works with TSL nodes and a small scalar adapter in the unit test.
export function formationTint(regional, formation, strata, loose, local, { mix, smoothstep, vec3 }) {
  const d = ROCK_DOMAINS;
  const domain = regional.mul(d.regionalWeight).add(formation.mul(d.formationWeight)).add(strata.mul(d.beddingWeight));
  const contact = smoothstep(...d.transition, domain);
  const rock = mix(vec3(...d.dark), vec3(...d.light), contact);
  return mix(rock, local, loose.mul(1 - d.talusRetention));
}

const beddingAxis = v => v.y.add(v.x.mul(0.11));

// Broad cliff bedding: the second coordinate varies along the fjord.
export function cliffBeddingUV(p, warp, vec2) {
  return vec2(beddingAxis(p).add(warp.mul(190)).div(900), p.z.div(21000));
}

// Analytic linear footprint, valid inside non-uniform shader flow. As before,
// the slowly varying noise warp is held constant over the pixel footprint.
export function cliffBeddingGradient(delta, vec2) {
  return vec2(beddingAxis(delta).div(900), delta.z.div(21000));
}
