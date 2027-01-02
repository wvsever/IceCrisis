// DEV artistic shoreline foam envelope. No geometry, wave-height or gameplay changes.
export function validateShoreFoamProfile(profile) {
  if (profile !== 'legacy' && profile !== 'coastal') throw new RangeError('Unknown shore foam profile');
  return profile;
}

/** Works with scalar TSL nodes and an injected smoothstep; all inputs except depth
 * and wind are normalized masks. Contact is a blurred solidity proxy, not a
 * distance in metres. Only shallow, near-map, non-ice contact can produce rock foam.
 */
export function shoreFoamCoverage(contact, depth, ice, wind, lace, near, smooth) {
  const local = smooth(0.04, 0.38, contact.clamp(0, 1));
  const shallow = smooth(0.15, 2.4, depth.max(0)).oneMinus();
  const rock = smooth(0.02, 0.20, ice.clamp(0, 1)).oneMinus();
  const energy = wind.clamp(0.30, 1.35).sub(0.30).div(1.05);
  const patches = smooth(0.43, 0.74, lace.clamp(0, 1).add(energy.mul(0.16)));
  return local.mul(shallow).mul(rock).mul(near.clamp(0, 1)).mul(patches).mul(energy.mul(0.36).add(0.12));
}
