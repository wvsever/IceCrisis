# Ice Race

A multiplayer race for one to eight players in the browser, with computer bears for the empty places. Everyone is a polar bear in a race boat; three laps through a channel in the pack ice or through a harbour. One player creates a race, chooses the course and sends the link; whoever opens it is in.

It is separate from [Arctic Leap](../arctic-leap/README.md) and [Last Ice](../last-ice/README.md) and changes nothing there. It reads four of the [models approved by the owner](../arctic-leap/docs/owner-approved-models.md) from Arctic Leap's folder when it is built, unchanged and without a second copy: the bear, the fish, one floe and the iceberg. The boats, the banks, the mountains and landmarks, the seals and gulls, the water and the sound are made in code.

## Rendering direction

Ice Race follows the [mandatory WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) and [game agent instructions](AGENTS.md). The game draws with one renderer, `WebGPURenderer` of Three.js, and all its own shaders are written in TSL. The same code runs on both backends:

- **WebGPU** is tried first, for every player. Browsers offer it only on https and on localhost, so someone who opens a plain http link to another computer gets WebGL 2.
- **WebGL 2** is used when WebGPU is not there, does not start within five seconds or is only software, and after WebGPU has been lost twice within ten minutes in the same tab, or refused something, such as a shader, before the first picture. The page then says why in `data-backend-reason` on the canvas; `data-backend` is what is really used and `data-backend-requested` what was asked for.
- When the graphics card is lost during play, the page reloads itself. The race goes on without the picture, and the server keeps the boat for two seconds. If WebGL 2 keeps failing as well, the page stops and says so. A page that has never been able to draw leaves the race.

For tests, `?debug&backend=webgpu` or `?debug&backend=webgl2` asks for one of them. That one is used or the game does not draw; it never takes the other. Without `debug` the address does not choose.

`npm test` fails when the old way of drawing comes back in `src/`: `WebGLRenderer`, `ShaderMaterial`, `onBeforeCompile`, or shaders in GLSL or WGSL.

## Run it
With [Node.js](https://nodejs.org) 22.18 or newer, on one computer:

```sh
cd games/ice-race
npm ci
npm start
```

Open http://localhost:8090, enter a name and create a race. The page shows the link to send. The others need only a browser on a laptop or desktop and a network that reaches this computer.

If the link does not open for others, the firewall of the computer is the usual reason: Windows asks about Node.js the first time, and the answer has to allow the network you are on. `PORT=9000 npm start` uses another port (in PowerShell: `$env:PORT = 9000; npm start`).

| Command | What it does |
|---|---|
| `npm start` | Builds the game and runs the server |
| `npm run serve` | Runs the server with the last build |
| `npm run build:development`, then `npm run serve:development` | The game with the [fjord of the Arctic Factory](../../arctic-factory/docs/lifecycle.md#use-in-development-builds-of-the-games) (`AF-LANDSCAPE-001`) behind every course, into `dist-development/`. Needs `DEVELOPMENT_CONTENT`; an ordinary build keeps the mountains made in code |
| `npm run dev` | Runs both while you change the code, at http://localhost:5173 |
| `npm test` | Tests the rules, the server and play over a slow connection, in Node, and that no old rendering is in `src/` |
| `npm run test:browser` | Races three laps in three real browsers; needs a build, a graphics card and Edge, or Chrome with `CHANNEL=chrome`. The game has to choose WebGPU by itself; `--backend=webgl2` or `--backend=webgpu` asks for one. `node e2e/race.mjs 2 15` is a short one with two, and `--course=harbour` races there. Pictures go to `test-results/` |
| `node e2e/backend.mjs --gpu` | Checks on the graphics card, in Chrome, that the game chooses WebGPU, that asking for WebGPU never gives WebGL 2, that WebGL 2 takes over with the right reason when WebGPU is taken away, what happens when the graphics card is lost, that real pictures are drawn, and that the waves on the graphics card are those of the rules. Needs a build |
| `node e2e/scenery.mjs` | Seventeen fixed views of the pack ice, or fourteen of the harbour with `--course=harbour`, see below. Needs a build |
| `node e2e/speed.mjs --gpu` | Measures frame times at 1920 × 1080 on the graphics card, in the installed Chrome: at the fixed views, and in a real race against seven computer bears. `--root=<games/ice-race of another worktree>`, given twice, compares two builds in turn; `--extra="mirror=0"` adds words to the address of the second build, to measure one effect. Works with older builds too. Without `--gpu` it only shows that the script works |
| `node e2e/moments.mjs` | Four moments of a real race with the race display, on either course: just after the start, among other boats, a boost and a jump. Always the same race, so builds can be compared; `--root` takes another build |
| `python e2e/compare.py <before> <after> out.jpg` | Puts two folders of pictures side by side, and refuses those that were not made in the same way. Its numbers say how much changed, not whether it is better |

## Visual scenery screenshots

The [Ice Race scenery screenshots workflow](../../.github/workflows/ice-race-scenery.yml) runs once a day on main when the game changed, and can be started by hand for any branch. It builds the exact selected commit, then captures seventeen fixed camera views of the pack ice and fourteen of the harbour at 1920 × 1080 in headless Chromium, each in one job for WebGPU and one for WebGL 2. The twelve original views of the pack ice remain unchanged for matched comparisons; three supplemental views isolate the village, walrus and shipwreck details, and two show the glacier along its foot and after both collapses. Both draw in software (SwiftShader). A job fails when the game uses another backend than the one of that job, so WebGL 2 never counts as WebGPU. The output artifacts contain original PNGs and a manifest recording camera coordinates, field of view, fixed environment time, exact checkout, browser, the backend that was asked for and the one that was used, renderer, draw counts, and SHA-256 hashes. Artifacts expire after 14 days. The local-only capture mode does not join a race or alter its authoritative simulation. These views are static scenery evidence, not proof of multiplayer performance or visual approval.

To reproduce locally with Chromium installed:

```sh
npm run build
npx playwright install chromium
node e2e/scenery.mjs                          # WebGPU in software
node e2e/scenery.mjs --backend=webgl2         # WebGL 2 in software
node e2e/scenery.mjs --course=harbour         # The other course
node e2e/scenery.mjs --build=dist-development  # With the fjord of the Arctic Factory
node e2e/scenery.mjs --build=/tmp/preview      # A build in another folder, such as the one with Factory objects
node e2e/scenery.mjs --gpu                    # WebGPU on the graphics card, in the installed Chrome
```

The last one needs no Chromium of Playwright, and fails when Chrome draws in software. Give a folder as the first word to put the pictures somewhere else.

The [Ice Race workflow](../../.github/workflows/ice-race.yml) also runs `node e2e/backend.mjs` in software. The game does not choose software WebGPU by itself, so there it only shows that WebGPU works when asked for, and that the fallback works. That the game chooses WebGPU for a player, and how fast it is, has to be checked on a real graphics card.

Open the run's **Artifacts** section and download `ice-race-scenery-<course>-<backend>-<commit>`. Use matching case identifiers and camera metadata when comparing two revisions. A failed or partial capture is not accepted as a complete catalogue. A separate `ice-race-review-<course>-<backend>-<commit>` artifact contains the labelled contact sheet generated only after independently decoding and verifying the original PNGs; use the original images for full-resolution review.

## Play

| Input | Action |
|---|---|
| W or arrow up | Gas |
| A and D, or arrow left and right | Steer |
| S or arrow down | Brake, then reverse |
| Space, while steering | Drift: the boat turns tighter |
| Space, without steering | Use a fish for a boost |
| E | Use a fish for a boost, also while steering |
| R | Back to the middle, standing still; only for a boat that is stuck or goes the wrong way |
| Gamepad | Right trigger gas, left trigger brake, left stick or cross steers, and the stick also a little, A drifts, X or right shoulder boosts, Y goes back to the middle |
| M | Sound on or off |

There are two courses. The host picks one before the race, also between two races:

- **Pack Ice:** a wide, fast lap through the ice, with cliffs and a glacier that come down.
- **Harbour Run:** a shorter lap with eight sharp corners between quays, jetties and moored ships. Nothing falls here, but the ships, jetties and buoys are hard. Four ramps and eleven places with fish.

About the pack ice:

- The ice itself shows the way. Headlands narrow the channel, mostly on the inside of bends, and broken ice is piled up highest on them and on the outside of bends.
- Each part of the lap has its landmark: the arch at the start, a village on a stony shore, a glacier front, basalt columns, dark cliffs with gulls, a tunnel through the ice, a ship stuck among towers of old blue ice, walruses, and a lighthouse. Seals lie along the banks. None of these can be hit.
- Seven floes have been pushed up on one side: ramps. Two red flags mark each one, and the map shows them as arrows. Drive up the low end and the boat flies for 25 metres or more, over ice and other boats. In the air it keeps its speed but hardly turns. The sides and the high end stop a boat. Landing with the bow straight ahead gives a push. There is a way past on both sides.
- Nothing else lies in the middle; a few lumps of clear ice lie along the sides.
- Low waves run over the open water of every course. At speed a boat flies off their tops, for a third of a second or so on a low one and for a second on a high one, and comes down in spray. It hardly steers up there, so the waves are low in sharp bends, along the ice and around the ramps. The waves of falling ice throw boats much higher.
- The bear turns the wheel with both arms and leans into the bend.
- Ice breaks off the glacier and the cliffs, about every nine seconds at each. It cracks and shakes loose first. The splash sends out waves that lift, turn and push boats, and the ice that comes up again throws them aside.
- In the second and the third lap a whole part of the glacier comes down as the leader gets near: ice pours out of the cracks, the front slumps into a cloud of ice dust, and two large waves follow. It leaves a blue scar, rubble and drifting ice. The rubble cannot be hit.
- Fish leap out of the water at thirteen places. Rings in the water show where. Drive close enough and your bear catches one and keeps it, three at most. Each gives 3 seconds of extra power, building up over the first two, when you use it. The nearest bear gets the fish; bears at the back reach further than those in front. The fish stays away for 4 seconds after that.

On both courses:

- Slush along the banks slows a boat down.
- Boats bump each other and everything that stands or floats in the water. Boats that have finished no longer touch anyone.
- The first player is the host and starts the race; when the host leaves, the next one is. The places at the start are drawn by lot.
- Close behind another boat, its slipstream pulls you along.
- At full speed a boat turns wide. Sharp bends go best with a drift, or with less gas.
- A boat that pushes against the ice turns along it by itself.
- The host chooses how many computer bears join, up to seven; they make room for people. They differ in speed, and one that is far ahead of the nearest player uses less gas until the player is near again, so there is always someone to race. They never get extra speed. One person can race alone too.
- The race display shows your last and best lap, and the best one ever on this course in this browser.
- You hear the engines of the others from about 55 metres, on the side where they are, so you know that someone is coming past before you see it (`src/rivals.ts`).
- After the finish you watch the first boat that is still racing. Once every player is in, the host can go straight to the results with Enter (Y on a gamepad); the computer bears then sail the rest at once.
- 30 seconds after the first one has finished, the race is over for the others too.
- Someone who loses the connection or reloads the page gets the same boat back within 2 seconds; after that the boat is out of the race. Several people at one address outside this computer can have up to 40 connections and 10 races at once. Someone who opens the link during a race watches, and is in the next one.

## How it is built
- `src/sim` holds the rules and the track and uses no browser or drawing code. It runs in fixed steps of 1/60 second, on the server and in every browser.
- `src/sim/autopilot.ts` drives the computer bears, on the server, and boats that have finished. They follow the same rules as everyone and get no extra speed. `easing` in `server/mode.ts` lets one that is far ahead wait for the players.
- `server/mode.ts` describes a race to the rooms that all multiplayer games share, [`arctic-engine/server`](../../arctic-engine/server/README.md), and `server/main.ts` starts them. The server decides where the boats are. Browsers only send which keys are down, one per step, so a changed browser cannot drive faster. It keeps everything in memory, uses nothing but Node itself, and runs the TypeScript files as they are.
- `src/net/protocol.ts` holds the messages, which are Ice Race's own. Raise `PROTOCOL` when an older page and a newer server would misunderstand each other; the page then asks to be loaded again. Only pages from the server's own address may connect; `ALLOWED_ORIGINS` lists others, separated by commas, for a server behind a proxy.
- `src/net/pilot.ts` hides the delay, with the prediction of the [engine](../../arctic-engine/net/README.md): it plays the rules on from the last state of the server with the keys that are still on their way, and lets small differences glide away.
- Where a fish is follows from the time in the race alone (`src/sim/fish.ts`); the server only passes on which ones were caught.
- A course is data: `src/sim/pack-ice.ts` and `src/sim/harbour.ts` describe one each, `src/sim/track.ts` works out the banks and everything a boat can hit, and `src/sim/courses.ts` lists them. A course in `TRIALS` there is not for players yet: only a build and a server with `VITE_ICE_RACE_TRIALS=1` show it (`VITE_ICE_RACE_TRIALS=1 npm start`, or `npm run dev`). Its landscape goes in the table in `src/view/settings.ts`. The rules take the course as input. The drawing follows from the same numbers. The tests check that there is always a way through, and that every jump ends in the channel.
- When and where ice falls follows from the time in the race and a number the server draws for each race (`src/sim/calving.ts`). Every browser gets that number, so a changed browser could tell where ice will fall. That is a known limit; hiding it would change the rules. The shader of the water uses the same waves as the rules; `src/view/calving.ts` draws the blocks.
- The server passes on when the great collapses happen, as that depends on the boats. `src/view/collapse.ts` draws them; the wall is `public/ice/glacier-wall.glb`, made by [`game_front_race.py`](../../arctic-factory/producer/README.md) of the Arctic Factory with the parts that fall, the parts that stay and the fresh breaks behind them. `src/view/glacier.ts` bends it along the shore.
- `src/view/setting.ts` says what the landscape of a course has to give; `src/view/pack-ice.ts` and `src/view/harbour.ts` do so. The harbour is fetched when someone chooses it. `harbour-plan.ts` says where everything there stands, and `harbour-objects.ts` makes the houses, ships and the rest.
- `src/view/passage.ts` is the landscape of Icebreaker Passage, a trial. `passage-plan.ts` says where everything stands and lists every lamp, on land (`LAMPS`) and on the ship (`SHIP_LAMPS`); `lamps.ts` makes their bodies and all lit glass, `icebreaker.ts` the ship, `floes.ts` the drifting ice and `passage-objects.ts` the rest. A thing with `userData.moves` is kept out of the baked shadows and of the mirror in the water; with `userData.mirrors` as well its reflection goes along with it.
- `src/view/coast.ts` decides where the shore is stony or has old blue ice, and builds the village, the basalt, the ship and the lighthouse.
- A snow course is `makeSnowCourse` with a plan of its own (`src/sim/fjell.ts`): line, heights, kickers, rollers, lake and boulders. `src/sim/snow-course.ts` makes one height grid of it, which the rules and the drawing both read. The course brings the rules of the snow scooter (`src/sim/scooter.ts`) in `rules`, so laps, rankings, computers and the server stay as they are. `src/view/snow/` draws all of it. Fjell Trail is on trial: players do not see it.
- `src/view/land.ts` holds the mountains, landmarks, seals, gulls and snow in the air. It only draws; the rules know nothing of it.
- `src/view/hull.ts` holds the boat. All boats share its shapes; only the paint and the number differ.
- A course has waves that never stop when its plan has a `sea` (`sim/sea.ts` in the engine); with `sheltered` they follow a map of how open the water is, which `open` in `src/sim/track.ts` works out from the bends, the banks and the ramps. The water shader reads the same map. `fall` in `src/sim/race.ts` lets a boat fly wherever the water, by all waves together, falls away faster than the boat.
- Drawing that other games use too is in the [Arctic Engine](../../arctic-engine/README.md). This game imports it from there. In `src/` is only what belongs to Ice Race; an engine file in this list is named with its folder in the engine.
- `src/view` draws with Three.js on WebGPU, or on WebGL 2 where that is not there; `gpu/renderer.ts` in the engine starts it. The materials are in `water.ts` here, and in `ice/ice.ts`, `sky/sky.ts` and `effects/particles.ts` in the engine; `still.ts` draws the shadows and the sky light of all that stands still, once for each course; `picture/film.ts` turns light into the finished colour at the end of each material, so that spray and dust mix in the finished picture. A new material that has `fog: false` has to give finished colours itself. `swell.ts` has the waves of the rules in TSL. On WebGPU all bears have fur of single locks (`fur.ts`), moved by one compute pass; on WebGL 2 only your own bear has the fur of the model. `bear-forms.ts` gives the bodies fewer triangles farther away. A computer that cannot keep up gets fewer pixels.
- A course can bring its own light (`sky/light.ts` in the engine): `DUSK` in `sky/states.ts` is that of Icebreaker Passage, with stars and northern lights (`sky/aurora.ts`) that only its sky has in its program. `lamps.ts` lets a landscape carry lamps, standing or on a ship, and gives each boat a bow light. On WebGPU a compute pass sorts them into blocks of the view; on WebGL 2 the six that matter most to the camera light things, and the others are only seen. Scenes without lamps keep their programs.
- Add `?debug` to the address to reach the running game as `iceRace` in the console. `iceRace.graphics` tells which backend is used and why, the graphics card, the number of frames, and the first thing the graphics card refused (`fault`).

**Icebreaker Passage** (on trial) is a lead at dusk with an icebreaker under way in it. Things that move by the clock of the race are `movers` in the plan (`src/sim/track.ts`): their place follows from the tick alone, so the server and all browsers agree on it. A mover with a `wash` has waves behind it that boats jump over, and its screws push boats back (`src/sim/wake.ts`, the same in `src/view/swell.ts`). `src/view/passage-plan.ts` says where everything and every lamp stands, `src/view/passage.ts` builds it. `brash.ts` moves the loose ice in compute shaders, `wash.ts` draws the white water, `smoke.ts` the sea smoke, which the last pass of the picture puts in front of things (`veil` of a landscape). What floats asks `waves` of the ground for the height of the water.

**Platform Slalom** (on trial) is an open sea. A course whose setting has `openSea` gets no land or pack ice; its waves come from `sea` in the plan (`sim/sea.ts` in the engine), the same on the server, for the boats and in the shader (`arctic-engine/water/wave-trains.ts`). `foam-field.ts` there keeps the foam that waves, boats and platform legs leave behind in a picture on the graphics card. `src/view/slalom-plan.ts` says where everything stands, `src/view/slalom-gear.ts` makes the boom, the start banner, the flare and the spray against the legs.

## Putting it on a server
One Node process serves the page and the races on one port. A proxy in front has to pass WebSockets on (`/ws`) and gives https; the server has none itself. If the proxy puts the game under a path such as `/ice-race/`, it has to take that path off again before it passes a request on. All players of a race have to reach the same process. There are no accounts: whoever has the link can join.

[Keystone](../arctic-leap/docs/keystone-integration.md) was planned as a host for static files, so running this process there still has to be arranged.
