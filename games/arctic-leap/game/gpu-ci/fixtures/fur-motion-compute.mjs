import { WebGPUGraphics } from '../../src/rendering/webgpu-graphics.ts';
import { NativeFurGuides } from '../../src/rendering/fur-motion-compute.ts';
import { FurMotionHistory, furMotionForcing } from '../../../../../arctic-engine/creatures/fur-motion.ts';
import { dryCoat, weather } from '../../../../../arctic-engine/creatures/fur-weather.ts';
import { DT } from '../../src/simulation/constants.ts';

const result = { status: 'failed', errors: [], comparisons: [] };
let session;
try {
  const opened = await WebGPUGraphics.openForGame();
  if (opened.status !== 'ready') throw Error('Native session: ' + opened.status);
  session = opened.session;
  result.actual = session.diagnostics.backend;
  result.identity = session.diagnostics.rendererIdentity;
  const cpu = new FurMotionHistory(), compute = session.computeArchitecture(4096);
  const gpu = new NativeFurGuides(compute, 'ar03-guides', cpu.snapshot());
  let replacement;
  let coat = dryCoat(), last = [0, 0];
  const compare = async (guides, tick) => {
    await compute.completed();
    const actual = Array.from(new Float32Array(await session.nodes.getArrayBufferAsync(guides.attribute)));
    const s = cpu.snapshot();
    const expected = [...s.short.offset, ...s.short.velocity, ...s.long.offset, ...s.long.velocity,
      ...s.previous.short, 0, 0, ...s.previous.long, 0, 0];
    result.comparisons.push({ tick, actual, expected, maxError: Math.max(...actual.map((x, i) => Math.abs(x - expected[i]))) });
  };
  session.device.pushErrorScope('validation');
  try {
    for (let tick = 1; tick <= 360; tick++) {
      const mode = tick <= 60 ? 'ice' : tick <= 90 ? 'air' : tick <= 150 ? 'swim' : tick <= 210 ? 'climb' : 'ice';
      const x = tick <= 60 ? 1.8 : tick <= 90 ? 9 : tick <= 210 ? 1 : 0;
      const z = Math.sin(tick / 23);
      const state = { tick, bear: { mode, velocity: { x, y: 0, z }, yaw: tick / 77 } };
      coat = weather(coat, tick * DT, mode, mode === 'swim' ? -0.47 : 0.18, Math.hypot(x, z));
      const input = furMotionForcing(state, coat, last);
      if (!cpu.advance(state, coat) || !gpu.advance(tick, input)) throw Error('Tick rejected: ' + tick);
      if (replacement && !replacement.advance(tick, input)) throw Error('Restored tick rejected');
      last = [x, z];
      if ([60, 90, 150, 210, 360].includes(tick)) await compare(gpu, tick);
      if (tick === 150) replacement = new NativeFurGuides(compute, 'ar03-restored', cpu.snapshot());
    }
    await compare(replacement, 360);
    result.duplicateRejected = !gpu.advance(360, { short: [0,0], long: [0,0], shortRate: 16, longRate: 8 });
    result.gapRejected = !gpu.advance(362, { short: [0,0], long: [0,0], shortRate: 16, longRate: 8 });
    result.snapshot = compute.snapshot();
  } finally { result.validation = (await session.device.popErrorScope())?.message ?? null; }
  result.status = 'executed';
} catch (error) { result.errors.push(String(error)); }
finally {
  try { session?.dispose(); } catch (error) { result.errors.push(String(error)); }
  window.furMotionComputeResult = result;
}
