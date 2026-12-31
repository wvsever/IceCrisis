import { chromium } from '@playwright/test';

/** Stops the runs unless both backends of this browser draw with a real graphics card. */
export default async function (config) {
  const { channel, launchOptions, baseURL } = config.projects[0].use, browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const page = await browser.newPage();
    await page.goto(baseURL);
    const found = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      const gl = document.createElement('canvas').getContext('webgl2'), names = gl?.getExtension('WEBGL_debug_renderer_info');
      return { webgpu: adapter && { vendor: adapter.info.vendor, architecture: adapter.info.architecture, fallback: adapter.info.isFallbackAdapter },
        webgl2: names ? gl.getParameter(names.UNMASKED_RENDERER_WEBGL) : null };
    });
    console.log(JSON.stringify({ channel, version: browser.version(), ...found }));
    if (!found.webgpu || found.webgpu.fallback !== false || !found.webgpu.vendor || /swiftshader/i.test(found.webgpu.vendor + found.webgpu.architecture)) throw Error('WebGPU does not use a graphics card');
    if (!found.webgl2 || /swiftshader|llvmpipe|basic render/i.test(found.webgl2)) throw Error('WebGL 2 does not use a graphics card');
  } finally { await browser.close(); }
}
