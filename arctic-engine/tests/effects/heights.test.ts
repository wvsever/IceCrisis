import { Group, RenderTarget, Vector3, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { expect, test } from 'vitest';
import { Heights } from '../../effects/heights.ts';

test('ground preparation occurs only immediately before a submitted height pass', () => {
  const heights = new Heights(), ground = new Group(), at = new Vector3();
  const original = new RenderTarget(1, 1);
  let target: RenderTarget | null = original;
  let frame = 0;
  let borrowed: Scene | undefined;
  const events: string[] = [];
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next: RenderTarget | null) => { target = next; },
    render(scene: Scene) {
      expect(target).not.toBe(original);
      expect(scene.children).toHaveLength(1);
      expect(scene.children[0]).toBe(ground);
      borrowed = scene;
      events.push('draw:' + frame);
    },
  } as unknown as WebGPURenderer;
  try {
    for (; frame < 10; frame++) {
      at.x = frame;
      heights.look(renderer, ground, at, () => {
        expect(target).toBe(original);
        events.push('prepare:' + frame);
      });
      expect(target).toBe(original);
      expect(borrowed?.children).toHaveLength(0);
    }
    expect(events).toEqual([
      'prepare:0', 'draw:0', 'prepare:3', 'draw:3',
      'prepare:6', 'draw:6', 'prepare:9', 'draw:9',
    ]);
  } finally { heights.dispose(); original.dispose(); }
});
