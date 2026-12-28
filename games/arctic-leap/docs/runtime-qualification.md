# GPU-10 physical-device qualification procedure

Refs #345, #265, #338 and [rendering strategy](rendering-strategy.md). This is a procedure, not a result or approval.

## Build and environment

1. Select the successful exact-head Arctic Leap game QA run, download its static build and browser evidence artifact, retain the run URL, commit, lockfile SHA-256 and schema-2 build inventory. Verify every extracted dist file against its SHA-256 and size; reject missing, extra or changed files. Record owner-approved model hashes and revisions separately from accepted Factory receipts; this build inventory cannot attest actual loaded assets or an accepted closure.
2. Serve the unchanged build on a trusted HTTPS origin with the production-equivalent CSP and local assets. Record URL/origin and secure-context status. No remote asset requests, draft deployment or production authority exceptions.
3. On representative Windows 11 laptops, use current Edge and Chrome on at least one integrated and one discrete GPU configuration. Record the actual OS/browser/driver versions, GPU in use, power source/mode, display resolution, viewport/DPR, quality, selected backend and adapter/device feature limits where available. Hardware information stays in deliberate private QA evidence, not production telemetry. Do not infer actual adapter selection from GPU preference or browser brand.

## Comparable gameplay

Use the same exact build, model bytes, seed 20261227, camera/aim settings, viewport, input settings, quality and replay conditions for each backend. Start at low quality, then repeat with medium/high. Record requested and actually initialized backend separately; verify successful WebGPU device and pipelines using GPU-01/GPU-09 diagnostics when available. WebGL fallback or canvas context observation alone is not WebGPU qualification.

Cover approach/walk, crouch/charge, launch, catch and miss, landing, deliberate missed landing, swim, climb and restart. Capture the state and event sequence at simulation ticks, alongside gameplay video and screenshots. Use identical tick-indexed inputs for strict equivalence once the replay fixture is available; adaptive Bot playback is only a functional crossing witness. Compare authoritative positions, modes, events, catches, score and outcomes independently of cosmetics. Report missing states or unsupported operations, not invented samples.

## Performance and lifecycle

Record repeat count, warm-up, sampling window and capture overhead. Collect active frame p50/p95/p99 and samples, render CPU elapsed (not whole CPU), completed GPU queries when supported, per-pass draws/triangles, measured loading and transfer bytes, geometry and texture inventory and resource estimates with their assumptions. Keep unmeasured/unsupported values explicit; do not use CI software timings as physical hardware results. Repeat start/exit/restart and verify one canvas, input/audio cleanup, resource counts when exposed and no stale session state. Exercise supported loss/recovery fixtures; distinguish artificial loss from a naturally observed driver failure.

Record failed initialization, fallback, missing measurements, browser errors and external requests. Review matched video at gameplay camera distance for character, ocean, snow, ice, lighting, cues and contacts. Maintain separate functional, security, physical-performance and independent artistic review dispositions. No numerical hardware budget before representative measured hardware review; no release approval or Factory promotion from this procedure.

## Current limitations

Main at the initial audit uses WebGLRenderer; GPU-01 through GPU-09 integration, exact tick replay, actual loaded asset identity, device loss, resource and hardware qualification remain open. Schema-2 CI evidence binds static build bytes and observes the game canvas context; it cannot establish a real physical GPU, WebGPU device/pipeline execution, cross-backend equivalence or artistic acceptance.
