/**
 * Hands all work of a frame to the graphics card at once. three.js hands over each pass by itself, and the card may run dry in between. Here passes wait until
 * the frame is complete. What is written into buffers meanwhile goes in as a copy at the same place in the row, so every pass finds the numbers it was made with.
 */
import type { WebGPURenderer } from 'three/webgpu';

/** Off until a graphics card has shown that it helps: `?debug&together=1`. */
export const TOGETHER = { on: false };
interface Copy { to: GPUBuffer; at: number; from: number; size: number }

let store: GPUBuffer | null = null, owner: GPUDevice | null = null, bytes = new Uint8Array(1 << 18);
export function inOne(renderer: WebGPURenderer, draw: () => void) {
  const { device } = renderer.backend as { device?: GPUDevice }; if (!TOGETHER.on || !device) return draw();
  const { queue } = device, { submit, writeBuffer, writeTexture, copyExternalImageToTexture } = queue, row: (GPUCommandBuffer | Copy[])[] = []; let used = 0;
  const flush = () => {
    if (!row.length) return;
    if (used) {
      if (!store || owner !== device || store.size < used) { store?.destroy(); store = device.createBuffer({ size: bytes.length, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST }); owner = device; }
      writeBuffer.call(queue, store, 0, bytes, 0, used);
    }
    const all = row.splice(0).map((r) => { if (!Array.isArray(r)) return r; const e = device.createCommandEncoder({ label: 'writes' }); for (const c of r) e.copyBufferToBuffer(store!, c.from, c.to, c.at, c.size); return e.finish(); });
    used = 0; submit.call(queue, all);
  };
  queue.submit = (list) => { row.push(...list); };
  queue.writeBuffer = (to: GPUBuffer, at: number, data: AllowSharedBufferSource, offset = 0, size?: number) => {
    // Nothing is waiting, so nothing can be overtaken.
    if (!row.length) return writeBuffer.call(queue, to, at, data as BufferSource, offset, size);
    const view = ArrayBuffer.isView(data) ? data : null, one = (view as Uint8Array | null)?.BYTES_PER_ELEMENT ?? 1, start = (view?.byteOffset ?? 0) + offset * one, many = size === undefined ? data.byteLength - offset * one : size * one;
    if (used + many > bytes.length) { const more = new Uint8Array(Math.max(bytes.length * 2, used + many)); more.set(bytes); bytes = more; }
    bytes.set(new Uint8Array((view ? view.buffer : data) as ArrayBuffer, start, many), used);
    let last = row.at(-1)!; if (!Array.isArray(last)) row.push(last = []); last.push({ to, at, from: used, size: many }); used += many;
  };
  // Rare in the middle of a frame.
  queue.writeTexture = (...a: unknown[]) => { flush(); writeTexture.apply(queue, a as never); }; queue.copyExternalImageToTexture = (...a: unknown[]) => { flush(); copyExternalImageToTexture.apply(queue, a as never); };
  // Whatever is thrown away may still be needed by what is waiting.
  const kinds = [GPUTexture.prototype, GPUBuffer.prototype], gone = kinds.map((k) => k.destroy); kinds.forEach((k, n) => { k.destroy = function (this: GPUTexture & GPUBuffer) { if (this !== store) flush(); return gone[n]!.call(this); } as typeof k.destroy; });
  try { draw(); } finally {
    kinds.forEach((k, n) => { k.destroy = gone[n]!; });
    for (const name of ['submit', 'writeBuffer', 'writeTexture', 'copyExternalImageToTexture'] as const) delete (queue as unknown as Record<string, unknown>)[name];
    flush();
  }
}
