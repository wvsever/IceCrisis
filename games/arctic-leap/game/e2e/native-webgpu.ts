/** Settings that give a test real WebGPU on a computer without a graphics card, as on GitHub. The same as in playwright.gpu-ci.config.mjs. */
export const nativeWebGPU = {
  channel: 'chromium',
  launchOptions: {
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader',
      '--ignore-gpu-blocklist', '--enable-gpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader'],
  },
};
