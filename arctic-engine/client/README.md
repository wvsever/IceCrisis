# client: a multiplayer game on foot
Runs a small game in which players walk, jump and swim on drifting ice, in rooms of the [server](../server/README.md). The game describes itself as one object, `Game` in `game.ts`, and calls `run(game)`: its rules, words, scenery, models and results. With `choices` the host picks in the lobby what to play; the server lists the same ids in its `Mode`. Used by [Last Bear Standing](../../games/last-bear-standing/README.md) and [Arctic Rescue](../../games/arctic-rescue/README.md).

This is the top layer and it is optional. A game with another camera, other controls or no rooms uses the modules below it and leaves this one alone. Nothing in the engine may import it. Do not add switches here for a third kind of game: move the part both need to its own module.

| Files | What they do |
|---|---|
| `client.ts` | Opens the graphics, keeps the steps and the pictures going, ties the rest together |
| `session.ts`, `lobby.ts`, `page.ts`, `hud.ts`, `style.css` | The room and the pilot; the menu; the elements of the page; words over the picture |
| `input.ts`, `follow.ts`, `sound.ts` | Keys and mouse; the camera behind a bear; the sounds, made in code |
| `assets.ts` | Loads the three models that the game names |
| `stage.ts` | Sky, light, sea, ice and snow around the bears. `weather.ts`, `wind.ts`, `finish.ts`, `sea.ts`, `swell.ts`, `reflection.ts` and `tracks.ts` are its parts: how the shared modules are set for these scenes |

The ice in the picture is made from the shapes that the server sends, and the browser check compares the two. Never add ice to the scenery that a bear could take for real.

The renderer follows the [WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games): WebGPU without being asked, WebGL 2 through the same `WebGPURenderer` when WebGPU is missing or only software, and no fallback at all when `?debug&backend=webgpu` asks for it.

Checks: `arctic-engine/tests/client/architecture.ts` runs in the tests of both games, `arctic-engine/e2e/play-on-foot.mjs` plays them in a browser.
