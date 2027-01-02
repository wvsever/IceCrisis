# gpu

`renderer.ts`, `prepare.ts` and `order.ts` are used by Ice Race, Last Bear Standing and Arctic Rescue, `renderer.ts` also by Last Ice, the rest by Arctic Leap and `creatures/`.

- [`renderer.ts`](renderer.ts): `openGraphics` starts native WebGPU with every useful feature and limit, or WebGL 2 where that is not there. What it opened is one record: backend, what was asked for, the reason, the card, features and limits. `describe` gives it as plain data, and the canvas carries the main parts in its `data-` attributes. It also tells when the card is lost and what it refuses. A game that puts only finished pictures on the canvas, as Last Ice does, says `bare`.
- [`recovery.ts`](recovery.ts): counts how often a tab has lost its graphics card and says whether a reload makes sense, and when to pass over WebGPU. Four games use it: Ice Race, Last Ice, Last Bear Standing and Arctic Rescue. The game does the reload, and decides what to keep. What a phone takes from a page in the background is not counted, and the reload then waits until the page is back.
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

## PRG-01: native storage textures (DEV)

`NativeCompute.allocateStorageTexture(id, spec)` allocates a named, persistent 2D storage texture on the admitted device. It uses the same ID namespace, logical byte budget, high-water accounting, explicit release and loss/disposal lifecycle as native buffers. The portable format subset and usage checks live in `compute/storage-texture.ts`. Supported requests have one layer, one mip, one sample and storage usage; sampling and copies are optional. Render attachments, optional formats, arrays, mip chains and MSAA are intentionally not exposed yet. Bind group/storage access and format-specific sampling validation still belong to WebGPU; asynchronous driver errors are not synchronous allocation exceptions. Raw handles remain domain-owned through this service; do not destroy them or extract Three-managed textures. Recreate content and bindings on the replacement device. No GPU readbacks or waits are introduced by allocation. Accounting is logical texel bytes, not measured VRAM. WebGL 2 continues to use the domain's explicit visual fallback.

The existing native browser witness now writes a 2×2 integer storage texture, consumes it through a sampled texture binding in a dependent compute pass, and reads only the resulting buffer for diagnostic verification. No gameplay workload or visual default changes. Transient pooling and MRT attachment ownership are separate increments.

## PRG-01: scoped transient storage texture pool (DEV)

`NativeCompute.submitTransientTextures(label, specs, encode)` borrows distinct native textures by exact width, height, format and usage and encodes one synchronous command buffer on the admitted device. Multiple passes may use the same scoped texture. Reuse starts only after successful queue submission; WebGPU queue ordering preserves prior GPU access without CPU fences. The callback must not retain handles, views, bind groups or encoders, submit external commands, or return asynchronous work. Callers must fully initialize the contents they subsequently read; no content-preservation guarantee. Failed encoding discards its borrowed allocations. Nested native/TSL submissions are rejected. Raw-handle escape is a caller contract, not enforceable GPU capability isolation.

At most 16 idle textures are kept, charged to the existing logical budget. Valid new reservations evict oldest idle textures as needed, including for persistent buffers/TSL. Simultaneously borrowed textures cannot alias. `trimTransientTextures()` releases idle resources explicitly; loss/disposal destroys the entire pool. `transientTextureReport()` and the session snapshot expose idle bytes, count, hits, misses and evictions. This is a scoped native storage pool, not Three-managed render targets, general cross-submission aliasing or MRT attachment allocation. Native compute scheduling and WebGL 2 fallback remain unchanged.
