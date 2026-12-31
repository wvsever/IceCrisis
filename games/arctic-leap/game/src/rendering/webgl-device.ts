import type { WebGPURenderer } from 'three/webgpu';

const PAUSE = 2;

/** What the game asks of a graphics device, answered by the WebGL 2 context of the same renderer.
 * WebGL has no error scopes, features or limits by those names, and a lost context stays lost: the game opens a new one. */
export function webglDevice(renderer: WebGPURenderer): GPUDevice {
  const canvas = renderer.domElement, gl = canvas.getContext('webgl2')!;
  const lost = new Promise<GPUDeviceLostInfo>((resolve) => canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    resolve({ reason: 'unknown', message: 'WebGL context lost' } as GPUDeviceLostInfo);
  }, { once: true }));
  /** Looks now and then, as waiting inside WebGL would stop the page. */
  const finished = (fence: WebGLSync) => new Promise<void>((resolve) => {
    const look = () => {
      if (!gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) { setTimeout(look, PAUSE); return; }
      gl.deleteSync(fence);
      resolve();
    };
    look();
  });
  return {
    features: new Set<string>(), lost,
    limits: { maxTextureDimension2D: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number ?? 0, maxBindGroups: 4 },
    queue: { async onSubmittedWorkDone() {
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (fence) await finished(fence);
    } },
    pushErrorScope() {},
    async popErrorScope() { return null; },
    addEventListener() {}, removeEventListener() {},
    destroy() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  } as unknown as GPUDevice;
}
