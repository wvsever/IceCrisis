/** How far two pictures of the live scene lie apart, 0–255: on average and at the worst block. */
export function apart(a, b) {
  const far = a.blocks.map((block, i) => Math.max(...block.map((v, c) => Math.abs(v - b.blocks[i][c]))));
  return { mean: far.reduce((sum, v) => sum + v) / far.length, most: Math.max(...far) };
}

/** Every quality shows the same night: the marks keep their green, and the fish are as easy to see. */
export const alike = (frame, low) => apart(frame, low).mean < 6 && frame.marks > 0 && frame.around.length > 2 &&
  frame.around.length === low.around.length && frame.around.every((v, i) => Math.abs(v - low.around[i]) < 20);

export const NIGHT_QUALITIES = ['low', 'medium', 'high'];
export const LIGHT_ORDER = ['aurora', 'daylight', 'overcast', 'golden-hour', 'aurora'];
/** The pictures that each test has to draw, in order: in which light, at which quality. */
export const nightPictures = NIGHT_QUALITIES.map((q) => ['aurora', q]);
export const lightPictures = LIGHT_ORDER.map((light) => [light, 'low']);

const empty = (v) => Array.isArray(v) && v.length === 0;
const level = (v) => Number.isFinite(v) && v >= 0 && v <= 255;

function drawn(frame, [light, quality], backend) {
  return frame?.light === light && frame.quality === quality && frame.phase === 'ready' &&
    frame.api === backend && frame.pictures === 2 && empty(frame.errors) &&
    // 480 by 270 pixels in blocks of 30 by 30.
    Array.isArray(frame.blocks) && frame.blocks.length === 144 &&
    frame.blocks.every((block) => Array.isArray(block) && block.length === 3 && block.every(level)) &&
    Number.isSafeInteger(frame.marks) && frame.marks >= 0 && Array.isArray(frame.around) && frame.around.every(level);
}

/** The receipt of `live-scene.spec.mjs`, judged from its measurements again and not from the label of the test. */
export function validLiveScene(value, head, backend, scene) {
  const pictures = scene === 'night' ? nightPictures : lightPictures;
  if (!/^[0-9a-f]{40}$/.test(head ?? '') || value?.head !== head || value.requested !== backend ||
      !empty(value.errors) || !empty(value.external) || !Array.isArray(value.frames) || value.frames.length !== pictures.length ||
      !value.frames.every((frame, i) => drawn(frame, pictures[i], backend))) return false;
  const f = value.frames;
  if (scene === 'night') return f.every((frame) => alike(frame, f[0]));
  return apart(f[0], f[4]).most < 1 && [1, 2, 3, 4].every((i) => apart(f[i - 1], f[i]).mean > 4);
}
