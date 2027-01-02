# Arctic Leap: the game

A playable prototype (milestones M0 and M1) with most of M2: lighting, sky, ocean, effects, sound and scenery. The bear, fish and ice are [eight factory models listed under the owner's exception](../docs/owner-approved-models.md); the sounds are made in code. Local play can also use [factory drafts](#factory-drafts).

## Run it
You need a desktop computer or laptop, a current browser with hardware acceleration, and [Node.js](https://nodejs.org) 22.12 or newer.

```sh
cd games/arctic-leap/game
npm ci
npm run dev
```
Open http://localhost:5173 and press Start. Stop the server with Ctrl+C.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the game locally |
| `npm test` | Tests the simulation in Node, without a browser |
| `npm run models` | Calculates the simpler versions of the models again, after a model has changed |
| `npm run build` | Checks types and writes the static site to `dist/` |
| `npm run preview` | Serves `dist/` at http://localhost:4173 |
| `npm run test:drafts` | Crosses the course with the [factory drafts](#factory-drafts) on this computer |
| `npm run test:browser` | Plays the built game in Chromium (first time: `npx playwright install chromium`). Each file in `e2e/` is one feature: `npm run test:browser -- input.spec` or `-- graphics.spec night.spec` plays only those |

## Play
Cross ten drifting floes and catch fish in mid-air on the way. Then comes the next crossing: a new course each time, the same for everyone, with ice that drifts a little faster and water that takes your energy a little faster. Points and the streak go along, and the browser remembers your best journey. A course from the address stands by itself. There are five kinds of floe. Add `?seed=3` to the address for another course with two of them, or `?seed=3&course=varied-v3` for one with all five; see [courses](../docs/course-generation.md).

| Input | Action |
|---|---|
| W A S D | Run and swim; Shift walks |
| Mouse | Aim; moving it up makes the jump steeper |
| Space | Hold to charge, release to jump; Q cancels |
| Left click | Snap at a fish while in the air |
| E | Climb out of the water at an ice edge |
| M | Sound on or off, also with the button; the browser remembers it |
| Esc | Pause; losing focus pauses too |
| B | Show the collision shapes |
| Gamepad | Left stick runs, right stick aims, A charges and jumps, B cancels, X or a right shoulder button snaps, Y climbs, Start pauses |

| Landing marker | Meaning |
|---|---|
| Green ring with a dot | Safe landing |
| Amber dashed ring | Close to the edge |
| Red cross | Lands in the water |

The marker stays visible during the jump, and the line above the jump bar says which way a bad landing misses. Fine white rings on the water are always a fish about to leap; they show faintly through the bear. Lines have the same width at any size, and the landing fades a little once the bear has jumped.

A full charge jumps too far for most floes: let go when the landing marker is well inside the next one, or press Q and charge again.

A fish circles its spot, ripples tighten for a second, then it leaps for 1.2 seconds. Every gap has two fish that take turns on the same path, so one leaps about every two seconds; the gap gives one catch, and the other fish then leaves. Jump as it breaks the surface and click when it is near the bear's head. A fish gives 10 points, times up to 4 for a streak; falling in the water ends the streak. Each metre forward gives one point, once. In the water energy lasts 15 seconds. A crossing ends on the tenth floe; the journey ends when energy runs out, and the next one begins at the first crossing.

If the browser refuses to capture the mouse, drag to aim. Add `?seed=3` to the address for another course.

Choose the graphics level on the title page; the browser remembers it. `?quality=low`, `medium` or `high` in the address overrides it.

The light is chosen in the same way: daylight, overcast daylight, golden hour or a polar night with northern lights. `?light=daylight`, `?light=overcast`, `?light=golden-hour` or `?light=aurora` overrides the remembered choice. Overcast uses diffuse sky illumination with no visible solar disc and a weak directional source; actual-backend visual qualification remains separate. The northern lights move with the time of the game, so they stand still in a pause, and they do not move at all for players whose system asks for less motion.

| Graphics | Water reflects | Drawn pixels per screen pixel, at most | Shadow map | Effects |
|---|---|---|---|---|
| Low | The sky | 1 | 1024 | Few drops and prints; no breath or snowfall |
| Medium | Sky, ice and bear, at half resolution | 1.5 | 2048 | All |
| High | Sky, ice and bear, at full resolution | 2 | 4096 | All, with more of everything |

### Measure it
Add `?debug` to the address for a panel with frame times (p50, p95 and p99: half, 95% and 99% of the frames take no longer than this), script time, and the draw calls and triangles of each picture: shadows, water reflection and the view itself. Copy puts the text on the clipboard. The browser tests retain historical structural regression guardrails: 250,000 triangles in the view (300,000 on high) and 200 draw calls in all pictures together. They are not measured hardware performance targets.

WebGPU is the mandatory default rendering target ([repository policy](../../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games)); normal development startup attempts native WebGPU on admitted devices, with classified WebGL 2 compatibility fallback. Verify the actual backend and rendered frames; the preference is not a qualification receipt. Adapter selection is controlled by the browser and operating system. GPU acceleration takes place on the player's device, not Keystone. Consult the current [rendering strategy](../docs/rendering-strategy.md) for implementation and measurement status. Software-rendered CI does not establish hardware performance. Collect comparable measurements on physical laptops before defining numerical performance targets. See [client GPU architecture](../docs/architecture.md#client-gpu-and-evidence-led-performance).

## Models
`public/models/` holds the eight models and, for each, a `.levels` file with its simpler versions for use at a distance and under the fur. They are calculated beforehand by `npm run models`, because the content policy of a build refuses the WebAssembly that makes them. `npm test` fails if they do not fit their model. Together the models take 22.8 MiB. The game loads only the floes that its course uses: all five in the course of a launch without a seed, two (15.8 MiB in all) in the older ones.

Add `?shapes` to the address to play with temporary shapes instead.

## Staged polar bear preview (ENV-02)

After PB-11 registers a byte-verified integrated DEV revision or immutable TST nomination, preview it explicitly on the local development server:

```sh
ARCTIC_LEAP_BEAR_STAGE=DEV npm run dev
ARCTIC_LEAP_BEAR_STAGE=TST npm run dev
```

On PowerShell, set `$env:ARCTIC_LEAP_BEAR_STAGE = 'DEV'` before running `npm run dev` and remove it afterward with `Remove-Item Env:ARCTIC_LEAP_BEAR_STAGE`. Optional `ARCTIC_LEAP_BEAR_COMMIT` selects a full 40-character selection commit; otherwise HEAD is pinned at server startup. Restart the server to select another revision. An empty or invalid pointer, unavailable Git object, incompatible GLB framing, draft conflict or PRD request is an error, never a fallback. The selected bear alone uses generated local geometry derivatives; the fish and ice retain their existing approved models and derivatives. No editable source or evidence is served by the stage endpoint.

The title identifies the non-release stage and exact record revision; TST also shows its recorded game commit. A preview is not exact-build qualification: the running checkout/settings/backend may differ from the TST record, and these must be verified separately. Local staged selection is separate from the isolated static builds below. Unconfigured legacy development remains unchanged. Do not mix with factory drafts or `?shapes`. Run `npm run test:staged-bear` for synthetic selector and middleware regression tests.

## Isolated staged static builds (ENV-03)

| Command | Destination | Purpose |
| --- | --- | --- |
| `npm run build` | `dist/` | Legacy prototype and existing CI; non-release |
| `npm run build:dev` | `dist-staged/dev/` | Playable DEV review artifact |
| `npm run build:tst` | `dist-staged/tst/` | Frozen TST bear review artifact |
| `npm run build:prd` | None | Fails until trusted PRD authority exists |
| `npm run verify:release` | None | Fails until trusted production verification exists |

DEV/TST builds require a populated valid stage pointer, available exact Git objects, a clean game/Factory checkout, and no local drafts. Optionally set `ARCTIC_LEAP_BEAR_COMMIT` to an exact selection commit. Do not set a conflicting stage environment. Unlike local Vite selection, the static build needs the integrated GLB's sibling `.levels` file from the same immutable Git snapshot, included as an exact hash-bound dependency in its DEV stage record. PB-11 must produce it with the game’s existing derivative generator (`addLevels`, `addFurBase`, `packLevels`); do not reuse legacy bear derivatives. The loader still verifies geometry compatibility at startup.

The staged output contains only the chosen bear runtime pair and the seven companion model pairs from the game checkout, along with compiled game code. The normal public directory is not copied. Output cannot be redirected to `dist/` or the other stage. Each build has a visible NON-RELEASE title and `build-stage.json` containing stage, selection revision/commit, game checkout commit, recorded TST game commit, asset hashes and `releaseEligible: false`. Emitted asset hashes are checked after writing. For local review, clear stage environment variables and run `npm run preview -- --outDir dist-staged/dev` (or `dist-staged/tst`). Do not deploy either output as production.

A TST artifact is not qualified merely because it was packaged: the recorded and running game/backend/settings must still be independently reconciled, and the marker deliberately says UNVERIFIED. Existing `dist/` builds are labeled LEGACY/non-release without changing their model files. The explicit PRD build and release check reject all inputs until trusted production verification is implemented. No external deployment pipeline is activated or enforced by this increment.

## Factory drafts
Drafts on this computer replace the models of the game, for trying out new versions.

Put factory models in `drafts/` as `polar-bear-cub.glb`, `arctic-fish.glb`, `ice-floe-a.glb` to `ice-floe-e.glb` and `iceberg.glb`, then start `npm run dev`. Any that are missing are drawn as temporary shapes. Factory sounds go there too: `ambience.wav`, `jump.wav`, `land.wav`, `splash.wav`, `climb.wav` and `catch.wav`; missing ones are made in code. To make both, run [the producer](../docs/producer.md) and copy each `model.glb` and sound.

The drafts have no simpler versions for use at a distance, so the development server makes them while loading, with the simplifier that comes with Three.js. A build cannot do that.

Drafts are unreviewed. Git ignores the folder, and only the development server uses it: `npm run build` never includes them.

## How it is built
`src/simulation`, `src/world` and `src/session` hold the rules and use no browser or rendering code; a test enforces this. Everything else draws the state or collects input.

- **Fixed steps.** 60 per second. The same course and controls give exactly the same run. After a stall the game slows down instead of catching up.
- **Floe motion is a function of time.** The jump preview therefore flies the real jump, with the floes where they will be. Tolerance: a landing is within 1 mm of the preview at the moment of release (500 random jumps in `tests/jump.test.ts`). "Uncertain" means less than 0.25 m inside the edge.
- **Courses are checked, not assumed.** The generator accepts a floe only if, sampled over four minutes of drift, no floes come within 1.2 m, every hop is possible in both directions, and the fish leaps over the middle of the gap, where a good jump passes, clear of the ice. The second fish of a gap follows the first half a cycle later and draws no random numbers, so a seed keeps its course.
- **Assets** come only through `src/assets/loader.ts`, which gives a factory model where the host has one and a temporary shape otherwise. `src/rendering/animation.ts` plays the factory clips; the game state sets their timing, so paws, crouch, climb and leap keep step with the rules. **The page around the game** is reached only through `src/host/host.ts`.
- **No external requests.** The built page carries a content policy that blocks them, and the browser tests check for them.
- **Distant models are simpler.** `src/rendering/lod.ts` picks the simplest version whose error stays below about two pixels, separately for the view and the reflection. The floe under the bear is always drawn in full.
- **One list of moments.** `src/feedback/moments.ts` turns the game state into what just happened (a paw comes down, a fish breaks the surface, the landing becomes safe). It is meant for everything that reacts to play, such as effects and sound, and it never changes the game.
- **Effects are decoration.** `src/rendering/effects.ts` draws splashes, kicked-up snow, prints, breath and snowfall in at most four draw calls, from pools of fixed size and pictures made in code. They follow the game time, so they stop with the game.
- **Each paw stands on the snow under it.** The rules use a flat top, the visible snow is uneven. `bear-paws.ts` bends every leg by the difference (at most 6 cm), after the clips and springs.
- **Fish go around the bear.** The rules let a fish cross the place of a bear that does not snap at it. `src/rendering/fish-dodge.ts` draws it past the bear (`bear-body.ts` knows where the drawn bear is) and `bear-look.ts` turns the head to the fish during a snap. A caught fish goes into the open mouth. None of this decides a catch: that is up to the rules alone.
- **The camera steps aside when there is nothing to aim.** Right behind the bear a leap looks like standing up. In the air, in the water and on the way out the camera swings to the bear's side and comes closer; on the ice it goes back behind the aim. With reduced motion it stays behind.
- **A bear in the water is drawn a little beside its place.** The rules put it at its resting height at once and close against the ice. `bear-afloat.ts` lets it dive and bob after a fall, and draws it back so that its head stays out of the ice until the paws of the climb hold the edge.
- **Scenery is decoration.** `src/world/decoration.ts` places it from its own random numbers, derived from the seed, so the course stays the same. Drifting ice keeps at least 4 m from every floe, jump and fish. It lies along the whole course.
- **The bear wears the coat of the engine.** `src/rendering/bear-coat.ts` puts `arctic-engine/creatures/coat.ts` on it: thousands of locks that swing on WebGPU, layers of hair on WebGL 2. Water, snow and the light from the ice reach it from the rules of this game; `bear-shake.ts` shakes the water out. All of it is visual only. The temporary bear has no hair. The review views of the bear (`diagnosticView`) still draw `src/rendering/fur.ts`, which keeps account of where each material came from.
- **Sound starts with Start.** `src/audio` turns moments into sound. Builds make every sound in code, as stand-ins for the factory's. `synth.ts` makes them from noise, bubbles and grains, without recordings. `life.ts` adds what the rules know nothing about: breathing with the drawn breath, shaking dry with the drawn shake, and now and then ice that breaks or groans far away, which never means anything for play. Without audio the game plays silently.
- **The sky is that of the engine.** `src/rendering/game-sky.ts` gives `arctic-engine/sky/` the colours of the chosen light, and the water mirrors the same northern lights. The light of the sky on objects and waves is worked out more simply in `webgpu-lighting.ts`, from the same colours. That file also draws the thick, even cloud of `OVERCAST` and the grey of the review light.
- **One light.** `src/rendering/light.ts` holds the sun, the colours of the sky, the haze and the exposure as one profile, and everything that is drawn gets the same one. There are four: `DAYLIGHT`, `OVERCAST`, `GOLDEN_HOUR` and `AURORA`. Colours that were chosen by daylight are dimmed for the night with `underSky`, which adds nothing by day. `src/rendering/moonlit-fish.ts` keeps the fish easy to see at night: they shine against dark water and stay dark where snow lies behind them.
- **Crushed ice on the rims.** `src/rendering/rim-ice.ts` lays ridges of broken blocks along the edge of every floe. They are only drawn: the rules keep their flat top, so no block stands higher than 17 cm. Distant floes get blocks without worn edges.
- **Pack ice.** `src/world/pack.ts` places a field of loose floes around the course, and `src/rendering/pack-ice.ts` draws it from shapes made in code. It is scenery only: it lies at least 20 m from the route, out of reach of a jump or a swim, and is lower than the floes to land on. Only the floes in view are drawn; distant pack floes use simplified corners and ridge slabs. Drifting brash ice also compacts visible instances using conservative swept bounds, retaining each piece's colour and deterministic motion. The water behind the camera is left out as well.
- **Distant land and icebergs.** The land is a prerendered 360 degree picture, one for each light, in `public/backdrops/`. `src/rendering/backdrop.ts` adds the haze of the game to it at the start, from the distance of every texel. It is the same for every course and on every graphics level. Where it does not load, and with `?shapes`, `src/rendering/panorama.ts` paints snowy mountains and glaciers instead; `farBergGeometry` in `src/rendering/far-ice.ts` places the distant icebergs, which the [tool for broken ice](../../../arctic-factory/producer/README.md) has calculated. A lower graphics level leaves out the ones that take up the least of the view.
- **One film, one air.** `src/rendering/film.ts` turns light into picture colours for everything that is drawn, and gives floes, icebergs and distant land the same haze. Markers and cues are left out, so they keep their exact colours. It changes shader text of Three, and stops with an error if a new version of Three has no place for it.
- **Snow and bear touch.** `src/rendering/contact.ts` follows the paws; the snow uses it for the shade and the rim of pushed-up snow around each paw, and the bear stands 1 cm deep in it. The rules use a flat top, but the snow one sees rises and falls by up to 6 cm around it, so `snow-level.ts` reads its height from the model: the bear is drawn at the mean height under its paws, and snow above a paw gives way in the shader. This moves only the picture. The coat gets light back from the snow below, less in the air and almost none in the water. The temporary bear has no paw joints, so it does without.
- **Every floe has its own snow.** `src/rendering/snow.ts` adds wind ridges, glazed patches, grain and, on High, sparkle to the material of each floe, placed by the seed. Blown snow closes some of the open cracks, in other places on every floe, and each floe has an old crack that froze shut, so floes of one model do not look alike. Each floe also has a past, from `src/rendering/snow-pattern.ts`: freshly snowed over, drifted, swept bare to blue ice, soiled with sand, or washed by the sea along the rim. Neighbours never share one. It also lets the sun shine through the edges of the ice. It changes only colour and light: outline, height and collision stay the same. Temporary shapes keep their plain material.
- **Waves run with one wind.** The ripples in `src/rendering/ocean.ts` are one repeating texture of pointed waves, drawn at up to five sizes, three on Low. The large ones follow the wind, diagonal to the sun so that their sides catch it; the small ones cross them, so crests break up. The finest stay in calm patches too; without them the water near the camera looks smeared. Foam is white only where it piles up, and the water beside a floe is clear enough to show the ice below it, which fades out before its outline would show.
- **Waves are decoration.** The rules use flat water at height zero. The swell stays below the lip of the ice, so it never hides where the bear can stand. Foam follows the real ice edge.
- Tuning values are in `src/simulation/constants.ts`.

## Scale and collision
Metres, Y up, +Z forward, water at height zero, as in the factory.

| Shape | Source |
|---|---|
| Bear | Factory capsule 0.36 × 0.60 × 1.05 m, origin between the paws; walk 0.39 and run 1.85 m/s |
| Fish | 0.445 m long, origin at the centre |
| Floe A | 5.65 × 5.23 m overall; collision box 4.97 × 4.60 m |
| Floe B | 4.75 × 5.91 m overall; collision box 4.18 × 5.20 m |
| Floe C, long and narrow | 3.54 × 6.23 m overall; collision box 3.12 × 5.48 m |
| Floe D, small and thick, broken blocks along the rim | 5.12 × 5.12 m overall; collision box 4.50 × 4.51 m |
| Floe E, wide and angular | 6.06 × 5.50 m overall; collision box 5.33 × 4.84 m |

- The floe boxes and the bear capsule match the exported draft models to the millimetre. The foam follows their measured waterline.
- The factory's collision box is a rectangle, but the floes are rounded: 12% (A) and 16% (B) of the box is over open water, up to 0.9 m past the ice. The game keeps the box's size and height and cuts its corners to the ice. On floe D the outline also leaves out the broken blocks along the rim, so nothing lands on them.
- The bear is supported at its origin, so its paws can reach over the edge. The capsule is shown for scale; it does not collide by itself yet.

## Dependencies
Exact versions, with a lockfile. Only Three.js is shipped.

| Package | Version | License |
|---|---|---|
| three | 0.188.0 | MIT |
| @types/three | 0.188.0 | MIT |
| vite | 8.4.6 | MIT |
| vitest | 5.1.2 | MIT |
| typescript | 7.1.2 | Apache-2.0 |
| @playwright/test | 1.63.0 | Apache-2.0 |

Their own dependencies are MIT, Apache-2.0, ISC or BSD-3-Clause, plus Lightning CSS (MPL-2.0), a build tool that is not shipped.
