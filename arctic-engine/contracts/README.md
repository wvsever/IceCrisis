# Contracts

What modules of the engine and games agree on, as small TypeScript types. No code of a module belongs here. A change that breaks a second module needs a [decision](../../docs/architecture/decisions/README.md).

| File | Says |
|---|---|
| [`units.ts`](units.ts) | Metres, seconds, radians; which way is up and forward |
| [`light.ts`](light.ts) | A material gives linear light and the share of it that comes from the sky; the game's finish makes the picture of it ([decision 0005](../../docs/architecture/decisions/0005-materials-give-light.md)) |
| [`light-state.ts`](light-state.ts) | The light of a moment as plain data: sun, sky, clouds, air, exposure |
| [`frame.ts`](frame.ts) | Time, sun, wind and water height are the game's, and are passed in |
| [`waves.ts`](waves.ts) | Waves that count in the rules are a pure function; the picture follows it |
| [`layers.ts`](layers.ts) | Layers of three.js that mean the same in every module |
| [`memory.ts`](memory.ts) | Who makes something on the graphics card releases it |

`units.ts`, `waves.ts` and `layers.ts` know nothing of `three`, so rules and servers can use them. The others are for drawing.

No module uses `frame.ts`, `units.ts` or `waves.ts` yet. The first that does may still improve them.
