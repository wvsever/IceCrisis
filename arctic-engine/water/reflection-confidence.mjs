// Shared scalar TSL reflection edge confidence, equivalent to smoothstep over the footprint.
// Coordinates are intentionally unclamped until confidence has been calculated.
export function reflectionAxisConfidence(uv, footprint) {
  const t = uv.min(uv.oneMinus()).div(footprint.abs().max(0.002)).clamp(0, 1);
  return t.mul(t).mul(t.mul(-2).add(3));
}
