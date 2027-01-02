# tsl

Functions for shaders that all materials can use. What belongs to a game, such as the exposure, the sun or the air, is passed in. Two files do keep state, because every scene reads it: `light-now.ts` and `cloud-shadows.ts`.

| File | What it has | Used by |
|---|---|---|
| [`indirect.ts`](indirect.ts) | Bounded diffuse multi-bounce visibility; linear reflectance | Shared picture pass and Last Ice |
| [`snow.ts`](snow.ts) | Snow compaction, wetness and filtered crystal specular coverage | Shared ice surfaces |
| [`optics.ts`](optics.ts) | Mirror share after Schlick, light lost in water and air | Arctic Leap |
| [`value-noise.ts`](value-noise.ts) | Noise that is worked out in the shader, in one size or several. `skyNoise2D` and `sineNoise2D` match Arctic Leap's older GLSL; new work takes `valueNoise2D` | Arctic Leap |
| [`noise.ts`](noise.ts) | One seamless picture of noise, and its slopes | All games but Arctic Leap |
| [`read-where.ts`](read-where.ts) | `readWhere` reads a picture only at the points where it can be seen, which the graphics card hardly notices elsewhere | Ice floes, icebergs, the sea around the bears |
| [`clouds.ts`](clouds.ts), [`gravel.ts`](gravel.ts) | Two seamless pictures: slopes, soft clouds and cracks; and stones. Each is made once | Ice Race, Last Bear Standing, Arctic Rescue |
| [`film.ts`](film.ts) | The curves from light to a finished colour, and back | Ice Race, Last Bear Standing, Arctic Rescue, through `picture/film.ts` |
| [`haze.ts`](haze.ts) | How thick air is at a height and along a way, how much it hides, light at the horizon | Ice Race, Last Bear Standing, Arctic Rescue, through `picture/film.ts` |
| [`finish.ts`](finish.ts) | The two ways to end a material: linear light, or on the curve of the film ([decision 0005](../../docs/architecture/decisions/0005-materials-give-light.md)) | Ice Race |
| [`last-pass.ts`](last-pass.ts) | Whether the renderer has a last pass, and the colour that a material gives then | `picture/`, `sky/`, `land/` |
| [`light-now.ts`](light-now.ts) | `NOW`, the light that is on, `useLight`, which turns a state on, and `DAY`, with which it starts. One world is drawn at a time | `ice/`, `land/`, `effects/`, `sky/`, `picture/`, and the games through `sky/light.ts` |
| [`cloud-shadows.ts`](cloud-shadows.ts) | How much sun comes through the clouds that drift over the land | `land/`, Ice Race |
| [`uniforms.ts`](uniforms.ts) | `shared()`: a value that is the same in a whole picture | Ice Race, `sky/` |

**Values from the game.** Use `shared()` for what is the same for everything in one picture. With a plain `uniform()` three.js sends a copy for every object, which made WebGPU twice as slow in Last Ice. `uniform().onObjectUpdate()` is for what differs for each object, `materialReference()` for what differs for each material. In Ice Race the change saved 29% of the parcels in the first picture (3,162 to 2,246, with the same 831 draws) and 17% in a picture that also draws the reflections (294 to 243, 495 draws). Counted on software WebGPU, so this says nothing about time.

**Types.** The types of three.js 0.188 follow a vector through most sums, so a cast is seldom needed. The exceptions are colours and the film functions of three.js; `shared()` and `film.ts` hide those.

**Tests.** `npm run test:shaders` compiles each function on WebGPU and on WebGL 2 and compares it with plain numbers in [`tests/tsl/plain.ts`](../tests/tsl/plain.ts). A new function gets a case in [`tests/tsl/page.ts`](../tests/tsl/page.ts). The value noise is compared in Arctic Leap's `e2e/shader-foundation.spec.ts`.

`NOISE` never changes. Until 31 December 2026 asking for its slopes wrote them over it, so that Ice Race and Last Ice drew most things with slopes; they now ask for them by name.

**Light through ice:** `iceTransmission` in `optics.ts` shares a three-band Beer–Lambert attenuation model between `ice/frozen.ts` and `ice/floe-surface.ts`. Their existing directional lobes and relative thinness masks remain; the estimated optical paths are not measured thicknesses. The browser comparison includes the shared function.
