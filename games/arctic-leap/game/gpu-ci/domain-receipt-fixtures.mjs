// Minimal valid synthetic receipts used only to regression-test the contract.
export function newDomainValue(w, head, backend) {
  const base = { head, requested: backend, actual: backend, status: 'verified', errors: [], external: [] };
  const frame = { requested: backend, actual: backend, draws: 1, triangles: 2, distinctColors: 17 };
  if (w.daylight) return { ...base, frames: ['combined','direct-only','environment-only','no-shadows','no-haze','no-layered-clouds','sunward'].map(mode =>
    ({ ...frame, mode, readback: { distinctColors: 17, changedPixels: mode === 'combined' ? 0 : 1 } })),
    samples: [1,0.5,0].map(reference => ({ reference, pixel: [Math.round(reference*255),0,0,255] })) };
  if (w.night) return { ...base, frames: [[0,1],[0,0],[45,1],[0,1]].map(([seconds,intensity]) => ({ ...frame, seconds,intensity })), changedChannels: [1,2] };
  if (w.scenery) return { ...base, frames: ['daylight','aurora'].flatMap((profile,i) =>
    [['baseline',0,1],['node',0,1],['slush',0,2],['slush',12,3],['slush',0,2]].map(([mode,time,digest]) =>
      ({ ...frame, profile, mode,time,digest: digest+10*i }))) };
  if (w.pack) return { ...base, frames: [[0,2,1,1],[Math.PI,1,0,2],[0,2,1,1]].map(([yaw,near,far,digest]) =>
    ({ ...frame, yaw, selected: {near,far,triangles:2}, submitted:2,digest })) };
  return undefined;
}
