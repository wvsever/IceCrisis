import type { WebGPURenderer } from 'three/webgpu';
import { expect, test } from 'vitest';
import { NodeStats } from '../src/rendering/node-stats';

/** A renderer that draws its shadow map from inside the first picture that needs it, as Three does. */
function fake() {
  const render = { drawCalls: 0, triangles: 0 };
  const draw = (calls: number, triangles: number) => { render.drawCalls += calls; render.triangles += triangles; };
  let stale = true;
  const renderer = {
    domElement: { width: 640, height: 360 }, getPixelRatio: () => 1,
    info: { autoReset: true, render, reset() { render.drawCalls = 0; render.triangles = 0; } },
    render(what: unknown) {
      if (what === 'shadow') return draw(5, 500);
      if (stale) { stale = false; renderer.render('shadow'); }
      if (what === 'mirror') draw(3, 300); else draw(10, 1000);
    },
  };
  return { renderer, moved() { stale = true; } };
}

test('shadows, mirror image and view are counted apart, whichever picture draws the shadows', () => {
  const { renderer, moved } = fake(), original = renderer.render;
  const stats = new NodeStats(renderer as unknown as WebGPURenderer, 'high');
  const shadow = { calls: 5, triangles: 500 }, mirror = { calls: 3, triangles: 300 }, main = { calls: 10, triangles: 1000 }, none = { calls: 0, triangles: 0 };

  stats.begin();
  renderer.render('mirror');
  stats.drew('mirror');
  renderer.render('main');
  stats.drew('main');
  stats.end();
  expect(stats.report().passes).toEqual({ shadow, mirror, main, total: { calls: 18, triangles: 1800 } });

  // Without a mirror image the view draws the shadows, and nothing is left over from the frame before.
  moved();
  stats.begin();
  renderer.render('main');
  stats.drew('main');
  stats.end();
  expect(stats.report().passes).toEqual({ shadow, mirror: none, main, total: { calls: 15, triangles: 1500 } });
  expect(stats.report().peak).toEqual({ main, total: { calls: 18, triangles: 1800 } });

  stats.dispose();
  expect(renderer.render).toBe(original);
});

test('a picture that fails does not make the next one count as a shadow', () => {
  const { renderer } = fake(), draw = renderer.render;
  let fails = true;
  renderer.render = (what) => { if (fails) throw new Error('lost'); draw(what); };
  const stats = new NodeStats(renderer as unknown as WebGPURenderer, 'low');
  stats.begin();
  expect(() => renderer.render('main')).toThrow('lost');
  fails = false;
  stats.begin();
  renderer.render('main');
  stats.drew('main');
  stats.end();
  expect(stats.report().passes.main).toEqual({ calls: 10, triangles: 1000 });
});
