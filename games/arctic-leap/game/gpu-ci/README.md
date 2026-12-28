# GPU-09 — software backend verification

Detailed rendering policy remains in [rendering strategy](../../docs/rendering-strategy.md). This isolated first increment adds a dedicated diagnostic workflow on standard Ubuntu CPU runners and leaves the existing required game, structural, security and Factory gates untouched. It is not a replacement for them or GPU-10 integrated qualification.

The pinned Playwright Chromium browser explicitly opts into SwiftShader in CI only. Each matrix job records the observed API, adapter/renderer, browser version, exact checked-out commit and functional readback. The WebGPU probe uses a fallback adapter, checks its software identity, compiles WGSL, runs actual compute and render pipelines, validates known readback values, destroys resources/device and requests a fresh device. The WebGL 2 probe checks the actual context and software renderer and reads back a known pixel. Missing APIs, ambiguous software identity, or probe failures fail the diagnostic job; they are not successful skips. No physical GPU timings are collected.

The built game startup test observes successful context acquisition on the actual game canvas before and after exit/restart; it checks secure-context status, the CSP meta element and external requests. A game WebGL 2 fallback in the WebGPU job is explicitly labeled a coverage gap, not game WebGPU verification. Even an observed WebGPU canvas is startup-only evidence. The test does not claim that a context proves a rendered frame or all game materials work. Keep browser flags out of player configuration and production deployment.

Artifacts: capability.json and game-startup.json under the exact-head/backend artifact; retained failure traces where available. Diagnostic status is separate from application qualification. If the software probe fails, inspect the exact-head artifact/logs rather than adding permissive skips or switching to WebGL as a substitute.

Remaining increments, coordinated with GPU-01/02 and VP-10: explicit renderer backend diagnostics and forced selection; TSL generated shader and game pipeline validation; deterministic authoritative replay across backends; backend-specific visual fixtures with reviewed baselines; injected initialization failure/device loss recovery and disposal assertions beyond canvas removal; stronger CSP/asset verification and capability-dependent coverage. No laptop performance or release acceptance is established by these checks.

References: [Chromium SwiftShader documentation](https://github.com/chromium/chromium/blob/main/docs/gpu/swiftshader.md), [Chromium GPU initialization](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/gpu/ipc/service/gpu_init.cc).

## Negative-path and coverage evidence

The mandatory probes now also reject deliberately invalid WGSL/GLSL, verify a valid subsequent dispatch or draw, and reject an impossible WebGPU device limit. The built CSP is exercised using intercepted synthetic external requests: connect and script loads must produce enforced policy violations without reaching the route, while local fetch succeeds. A separate intercepted insecure HTTP origin must not expose WebGPU. These probes are not application-level device-loss recovery tests or production HTTPS deployment certification.

The Playwright coverage reporter writes exact-head `coverage.json` and an Actions job summary, including skipped, interrupted, failed and never-executed probes and any explicit game qualification gaps. A skipped mandatory probe cannot make this suite green; a successful browser capability probe still cannot establish actual game WebGPU qualification. No retries hide flaky outcomes. Keep domain-specific TSL tests with GPU-02 and integrated replay evidence with GPU-10; use this isolated suite for backend capability and security contracts.

## Strict domain fixture lane

The WebGPU software matrix job also executes the existing GPU-02 shared shader and GPU-03 skeletal coat browser fixtures using the proven SwiftShader Chromium flags. Both actual WebGPU and forced WebGL backend cases run in this lane. No domain test is copied or modified, and the ordinary browser suite retains its existing portability policy. The strict reporter fails if any of the four expected backend witnesses is missing, skipped, failed or never executed. It retains JSON witness bodies in `tsl-fixture-coverage.json`; screenshots and traces live in `tsl-fixtures/`. The capability receipt remains separate. Domain-specific test assertions still determine actual backend and functional success; no performance or full game WebGPU claim follows from a synthetic fixture.

Extend the explicit fixture inventory when new domain fixtures merge. Do not silently include or exclude fixtures based on runner availability. This lane does not replace GPU-10 integrated gameplay qualification or the existing game gate.

## Explicit receipt inventory

The strict reporter validates the nine merged capability tests (including GPU-01 frame and recovery probes, GPU-04 ocean and GPU-08 brash) and all four TSL cases, including normal-graph and coat measurement attachments. It parses body- and file-backed JSON, verifies the expected actual backend and status where available, checks exact head/request binding on receipts that declare them, and rejects duplicate, absent, malformed or mismatched evidence. The ocean test writes a standalone JSON receipt; the reporter reads it from the clean Playwright output directory without changing GPU-04-owned files. The game fallback remains a qualification gap, never actual WebGPU gameplay. The contract is regression-tested by Node's test runner in GitHub Actions; no additional runner is required.

GPU-05 and GPU-06 expanded fixture admission remains pending their current domain PRs; no new claim of lighting, ice or integrated runtime qualification is made here.
