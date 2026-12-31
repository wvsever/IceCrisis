# Qualification runs by hand

Long functional runs of the built game on both software backends, for the rows of the [acceptance matrix](../../docs/wg10-development-default-review.md). They are not part of the CI: together they take about an hour on four cores. They prove what the game does, not how fast a graphics card is, and they are not an independent review.

```sh
npm run build
export HEAD_SHA=$(git rev-parse HEAD) GPU_CI_BACKEND=webgpu   # this browser can draw with both backends
xvfb-run -a npx playwright test --config playwright.qualification.config.mjs
```

| File | What it does | Choose a part with |
| --- | --- | --- |
| `tapes.spec.mjs` | The recorded catch and the recorded miss, swim and climb, on both backends at low and high quality, by night, and on a device that cannot measure time. Every tick is compared with the simulation; the receipts are compared with `e2e/replay-evidence.mjs` and across qualities. | `TAPES=catch:low,recovery:high` |
| `sessions.spec.mjs` | Medium and high in every light, one session after another, with a jump and a restart. | `-g medium` |
| `lifecycle.spec.mjs` | Loss of the graphics while swimming (twice in a row, then again) and right after a catch; exit during recovery; a replacement that is lost too; a crash of the GPU process; eight sessions with counts of what stays behind. | `-g swimming` |
| `startup.spec.mjs` | Twelve faults at startup, for automatic and forced WebGPU, and models that do not arrive. | `-g noAdapter` |

`ON=webgl2` runs the lifecycle and the sessions on WebGL 2. Receipts and pictures are in `test-results/qualification`.

## On a real graphics card

`playwright.hardware.config.mjs` makes the same runs in the installed Chrome, or in Edge with `HW_CHANNEL=msedge`. It stops at once if WebGPU or WebGL 2 of that browser is not drawn by a graphics card, and prints which card it is. `VIEW=1920x1080` takes the pictures of the tapes at full size.

```sh
npm run build
export HEAD_SHA=$(git rev-parse HEAD) GPU_CI_BACKEND=webgpu
npx playwright test --config playwright.hardware.config.mjs
```

Not more than two at a time on a laptop. The clock of a tape is artificial, so none of these runs measures speed.
