/** Imports from one game into another that existed when this check was made, 31 December 2026. Take a line out when its import is gone. Add none. */
export const BETWEEN_GAMES: readonly string[] = [
  'games/common/view/client.ts -> games/ice-race/src/view/picture.ts',
  'games/common/view/client.ts -> games/ice-race/src/view/prepare.ts',
  'games/common/view/client.ts -> games/ice-race/src/view/renderer.ts',
  'games/common/view/coat.ts -> games/arctic-leap/game/src/rendering/fur-base.ts',
  'games/common/view/drops.ts -> games/ice-race/src/view/noise.ts',
  'games/common/view/hummock.ts -> games/ice-race/src/view/frozen.ts',
  'games/common/view/hummock.ts -> games/ice-race/src/view/ice-shapes.ts',
  'games/common/view/tracks.ts -> games/ice-race/src/view/film.ts',
  'games/common/view/tracks.ts -> games/ice-race/src/view/noise.ts',
  'games/common/view/tracks.ts -> games/ice-race/src/view/picture.ts',
];

/** Imports in the engine that go against the layers. The files came from Ice Race unchanged, with these in them. Take a line out when its import is gone. Add none. */
export const UPWARD: readonly string[] = [
  'arctic-engine/built/kit.ts -> arctic-engine/ice/ice.ts',
  'arctic-engine/effects/particles.ts -> arctic-engine/sky/light.ts',
  'arctic-engine/gpu/renderer.ts -> arctic-engine/picture/picture.ts',
  'arctic-engine/ice/frozen.ts -> arctic-engine/land/rocks.ts',
  'arctic-engine/ice/frozen.ts -> arctic-engine/sky/light.ts',
  'arctic-engine/ice/ice.ts -> arctic-engine/land/rocks.ts',
  'arctic-engine/land/mountain.ts -> arctic-engine/ice/frozen.ts',
  'arctic-engine/land/mountain.ts -> arctic-engine/picture/film.ts',
  'arctic-engine/land/mountain.ts -> arctic-engine/picture/picture.ts',
  'arctic-engine/land/mountain.ts -> arctic-engine/sky/drift.ts',
  'arctic-engine/land/mountain.ts -> arctic-engine/sky/light.ts',
  'arctic-engine/land/rocks.ts -> arctic-engine/sky/light.ts',
  'arctic-engine/sky/drift.ts -> arctic-engine/ice/frozen.ts',
  'arctic-engine/sky/sky.ts -> arctic-engine/picture/film.ts',
];
