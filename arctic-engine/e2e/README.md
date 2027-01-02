# Tools for browser checks

What the browser checks and capture scripts of the games share. They run in Node and may use any package; no module of the engine and no game may use them while it runs. Owner: [AE-10](../../docs/programme/statements/AE-10.md).

| File | Does |
|---|---|
| [`browser.ts`](browser.ts) | Options, a server for a game or a build, a browser with a graphics card or in software, errors of a page, and `witness` and `seen`: what really draws, noted outside the game. `demand` refuses anything else than was asked for |
| [`pictures.ts`](pictures.ts) | `examine` says why a picture may not be compared, by the rules of [`debug/picture.ts`](../debug/picture.ts). `revision` is the commit for a record |
| [`frames.mjs`](frames.mjs) | `takeFrames` decides from outside when a page gets a frame, and asks the graphics card how long each pass takes, or with `split` each material. Used by Ice Race's `speed.mjs` and `moments.mjs` and by `still.mjs` of Last Bear Standing |
| [`backend.mjs`](backend.mjs) | `checkBackends` proves which graphics a game uses, that it falls back only when it may, and what happens when the card is lost. Used by `e2e/backend.mjs` of Ice Race and Last Ice, which add a check of their own |
| [`on-foot.mjs`](on-foot.mjs), [`play-on-foot.mjs`](play-on-foot.mjs) | For the games that use [`client/`](../client/README.md): their page and server, and a game played to its end in every backend |

Used by all five games' baselines, and by the scripts in `e2e/` of Ice Race, Last Ice, Last Bear Standing and Arctic Rescue. Arctic Leap has its own capture protocol.

A game keeps a short `e2e/browser.mjs` that hands in its own Playwright and its own server. Its views and how it gets to them stay in the game. The canvas has to be called `view`.

Came from Ice Race, whose witness told drawing to the canvas from drawing to a target. The versions of Last Ice and of the games on foot are replaced.
