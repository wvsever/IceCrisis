# gpu

`renderer.ts`, `prepare.ts` and `order.ts` are used by Ice Race, Last Bear Standing and Arctic Rescue, `renderer.ts` also by Last Ice, the rest by Arctic Leap and `creatures/`.

- [`renderer.ts`](renderer.ts): `openGraphics` starts native WebGPU with every useful feature and limit, or WebGL 2 where that is not there. What it opened is one record: backend, what was asked for, the reason, the card, features and limits. `describe` gives it as plain data, and the canvas carries the main parts in its `data-` attributes. It also tells when the card is lost and what it refuses. A game that puts only finished pictures on the canvas, as Last Ice does, says `bare`.
- [`recovery.ts`](recovery.ts): counts how often a tab has lost its graphics card and says whether a reload makes sense, and when to pass over WebGPU. Four games use it: Ice Race, Last Ice, Last Bear Standing and Arctic Rescue. The game does the reload, and decides what to keep.
- [`prepare.ts`](prepare.ts): sends pictures to the card and builds programs before something is shown.
- [`three-internals.ts`](three-internals.ts): all that the engine uses of three.js without a promise in its documentation or types. Its test fails when an update takes one of them away.
- [`order.ts`](order.ts): draws what is large and often hidden last.
- [`breathe.ts`](breathe.ts): lets the page draw and answer between the steps of long work.
- [`capabilities.ts`](capabilities.ts): which backend a renderer really has, and whether it offers what a shader needs.
- [`compute/`](compute/): work on the graphics card that is not drawing. `NativeCompute` is the one owner of it on a device: it counts the memory against a limit, checks sizes, runs steps in order (`ComputeSchedule`), measures them when asked, and releases everything on close and on loss. From Arctic Leap, unchanged; its [description](../../games/arctic-leap/docs/native-compute.md) still holds.
- [`recent.ts`](recent.ts): the last measurements in a fixed amount of memory.

A game opens its [last pass](../picture/README.md) in the `opened` setting of `openGraphics`; the renderer knows nothing about it.

## Startup timings (PERF-04)

`openGraphics` publishes a versioned JSON observation on the active canvas, `data-gpu-startup` (`canvas.dataset.gpuStartup`). It records the requested and actual backend, overall elapsed milliseconds, attempt outcomes and individual adapter, device (including retry), renderer construction, renderer initialization and context/setup phase durations. An interrupted phase is observed only up to the point of failure or timeout; it is not a completed native operation. A late completion cannot rewrite the already-published attempt. Automatic fallback preserves the failed WebGPU attempt alongside the separate WebGL 2 attempt.

All durations are monotonic wall-clock observations, not GPU execution times. No extra GPU queue waits, pipeline creation, logging of personal hardware identifiers, or quality changes. The observation stops at renderer opening; it does not establish a rendered frame, model readiness, full scene readiness or stable-frame latency. Four games use this path. Arctic Leap still owns its own opening and first-frame timings.

Ice Race's existing `e2e/speed.mjs` includes the observation in each run's `graphics.rendererStartup` (null for older builds without this instrumentation). It retains independently witnessed backend, card and software/hardware checks, and existing first-picture and frame timing. See [PERF-04](../../docs/programme/reports/PERF-04.md) for the comparison protocol.

## PRG-01: compute/render dependency plan (DEV)

Extend the existing `NativeCompute.createSchedule` rather than create a separate renderer or frame loop. Native and registered TSL compute steps can now be ordered with a synchronous `kind: 'render'` callback (for example, an existing Three.js render or post-processing call). A render callback is a submission boundary; it must return void and must not await, allocate frame resources, or recursively run the schedule. Native batches never cross it. All GPU work must use the admitted renderer device; a callback cannot prove the identity of externally submitted work. Render timestamps remain the existing renderer's responsibility.

Optional `reads` and `writes` declare logical whole-resource identities. For resources declared by both relevant passes, RAW, WAR and WAW hazards require an explicit direct or transitive `after` edge. Two readers need no edge. External/persistent inputs are legal; callers own initialization, subresource identity, usage flags and actual bindings. This is dependency validation, not automatic barrier insertion, allocation or Three resource extraction. Existing compute-only plans remain valid. A failed partially submitted frame must be discarded/reinitialized by its cosmetic domain; successful CPU submission is not proof of GPU completion. Construct a new schedule and resources on device replacement. On WebGL 2, use the existing explicit visual fallback, not this native scheduler.

The existing native indirect draw browser witness exercises producer → render → overwrite → render with GPU-resident command data and diagnostic readback only after submission. Its separate submissions are a correctness boundary, not a performance improvement. No gameplay visuals or defaults change. Storage texture accounting, transient pooling, pipeline reuse across registrations, MRT/TSL integration, real hardware timings and production qualification remain separate increments.
