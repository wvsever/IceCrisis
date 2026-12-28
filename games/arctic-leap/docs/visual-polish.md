# Arctic Leap — visual and gameplay polish

Status: proposed M2/M3 development requirements following the owner-provided gameplay screenshots of 27 December 2026. Baseline inspected: main `e1ec237923c2afa266742c5fbce130c245c85745`. This is a specification, not an implementation, asset acceptance, measured benchmark or authorization to publish production assets.

## Target and screenshot assessment

Create a realistic, cinematic desktop third-person Arctic adventure with accessible skill-based jumping and fish interception. Preserve the standalone TypeScript/Three.js game, WebGL 2 compatibility tier and Keystone's role as a VPN-hosted static application. Owner decision (28 December 2026): pursue cinematic, highly detailed independent-PC-game quality using an advanced WebGPU tier and specialized Three.js rendering, not an engine migration. Follow the [two-tier rendering strategy](architecture.md#two-tier-rendering-strategy-owner-decision-28-december-2026). The screenshot shows convincing ocean direction, snowy ice, footprints and distant glacial scenery. It also shows an upright-looking airborne bear from the rear, a small hero silhouette, largely linear similar floes, a bright green landing marker and minimal score/progress HUD. A still frame cannot establish rig quality, animation continuity, contact correctness, dynamic motion, performance or current source revision. Reproduce in the game before diagnosing.

## Workstreams and ownership

P0 = next vertical-slice priority; P1 = subsequent polish. These are proposed priorities, not issue labels or exclusive claims. Reconcile actual main, open PRs, engineering claims and file scopes before work. Do not duplicate existing changes. Separate asset, Factory tooling and game PRs; split cross-module interfaces explicitly.

| ID | Priority | Scope and intended outcome | Existing work to reconcile |
| --- | --- | --- | --- |
| VP-01 | P0 | Hero art: natural cub proportions, recognizable quadruped silhouette, layered fur and wetness, physically plausible material response. Review front/side/rear and gameplay distance. | #64, #97, #65; canonical bear asset |
| VP-02 | P0 | Runtime animation: crouch, launch, airborne reach, catch, landing, locomotion, swim and climb with pose continuity, planted paws and state-driven crossfades. | #64, #97, #65, #95, PR #186 |
| VP-03 | P0 | Camera: damped follow, anticipation of next reachable floe, closer hero framing, collision avoidance, bounded FOV, readable aiming; optional intro/outro views outside active play. | Existing game camera and PR #198 |
| VP-04 | P0 | Course generation: staggered and curved floes, variable widths/gaps, later optional branches and fish routes; deterministic reachability, safe spawn and recovery. | Existing world/simulation; PR #201 |
| VP-05 | P1 | Ocean/ice interaction: authoritative floe motion, waterline foam, event-driven splash, wake and landing response; visual waves separate from collision. | PRs #199, #201; #95 |
| VP-06 | P1 | Ice/environment: varied snow, cracks, chipped edges, apparent thickness, glacial horizons, pressure ridges and distinct decorative brash ice. | PR #201; [scenery](scenery.md) |
| VP-07 | P1 | Fish: readable pre-leap ripple, natural fin/tail motion, simulated arcs, timed catch, water re-entry and synchronized score event; optional rare variants after baseline. | PR #198; #64, #95 |
| VP-08 | P1 | Lighting/atmosphere: coherent exposure, natural shadows, layered fog, bounded weather and optional sunset/aurora profiles. | [scenery](scenery.md); existing M2 rendering |
| VP-09 | P1 | HUD/audio/feedback: accessible trajectory and landing cue, score/combo/progress/charge, recovery status, event-synchronized audio, mute and pause. | PRs #198–200 |
| VP-10 | P0 | Integrated runtime verification and graphics performance: exact dependency closure, deterministic playback, representative browser captures, profiling and regression evidence. | #56, #65, #66, #95, PRs #197, #208 |

At the baseline PRs #197–201 were open, covering performance, landing/fish cues, effects, sound and scenery respectively. Their titles identify scope, not verified outcomes. Existing Factory acceptance (#58/#67/#71) and authority (#60/#70) remain distinct; no production bypass or new authority implementation is requested here. Use [engineering coordination](../engineering/README.md) where supported and disclose unavailable shared allocation. No new canonical asset ID, required clip, format or extension without reviewed contract changes.

## High-fidelity rendering direction

Build on existing VP-01–VP-10 ownership rather than launch duplicate workstreams. VP-10 coordinates backend qualification, comparative evidence and shared resource budgets; each visual workstream owns its feature implementation in the two tiers. Prioritize gameplay-distance character detail (directional fur, wetness, lighting and natural motion), realistic ice and snow, coherent ocean reflections/refraction and foam, atmospheric depth, shadows and bounded GPU effects. Use TSL and backend-specific shaders/compute where justified; retain quality-appropriate compatibility implementations. Share material intent, simulation state, canonical assets and gameplay events, not necessarily shader source. No visual effect may alter authoritative physics or obscure precision gameplay. Do not claim WebGPU support or better visuals without actual comparative browser evidence.

## Technical and gameplay acceptance

- Character: compare gameplay-distance silhouette and side/rear launch, airborne reach and landing footage against documented rights-cleared reference. Keep natural quadruped anatomy, validated bone/weight correspondence, no distracting interpenetration, continuous clip transitions and paw contact. Review wet/dry material consistency and measured GPU cost. Do not require full hair simulation.
- Interaction: use authoritative fixed-step states and swept contact for jump, landing and fish; animation and effects follow verified events. Test exactly-once score, missed catch, missed landing, moving-platform inheritance, swimming and climb. Keep playable transforms and collision aligned. Do not make animation overlap alone a catch condition.
- Camera and cues: ensure the hero, reachable target, landing prediction and relevant fish are readable at charge, launch, airborne, landing and recovery. Test near geometry, rapid direction changes, focus loss and restart. Use shape/text in addition to colour; avoid disruptive shake, depth of field or camera changes during precision aiming. Do not display a guaranteed landing when prediction is uncertain.
- Courses: version the generator; preserve fixed seed baseline and independent scenery random stream. Test multiple fixed seeds, moving-platform reachability, impossible-gap rejection, safe recovery and no decoration mistaken for safe ice. Keep a guaranteed completion path if optional routes are added. Document validated seed set and bounds rather than claiming universal solvability from a finite sample.
- Presentation: use bounded instancing/pooling, local effects, PBR and quality fallbacks. Align water level and playable surfaces with simulation; cosmetic swell and weather must not alter physics. No gameplay-changing cracking, buoyancy, storms, melting or difficulty/scoring changes without separate reviewed design and deterministic simulation tests. Do not introduce external runtime requests.

## Environment progression

Daylight Frozen Wilderness remains the M2 vertical slice. M3 options build on existing scenery profiles: Glacier Canyon (landmark-driven routes), Polar Sunset (warm/cool contrast), Northern Lights (night readability), Arctic Storm (cosmetic weather first), Frozen Caverns (arches and camera clearance). A melting-frontier course with changing geometry is a later separately reviewed gameplay experiment. These are optional profiles, not additional release gates or mandatory asset IDs.

## Evidence contract

For each increment provide:
1. Pinned base and exact PR head; game build, resolved asset IDs/revisions and hashes (or explicitly identified proxy/draft status), dependency closure, course seed, controls/replay, camera, viewport, quality and hardware/browser.
2. Comparable before/after screenshots and footage for applicable approach, charge, launch, reach/catch, land, swim, climb and restart. Include representative gameplay views and appropriate failure fixtures; keep exact artifact references. Distinguish an offline Factory render from actual browser runtime.
3. Positive and negative tests of the changed behaviour: e.g. unreachable route, collider misalignment, occluded cue, duplicate catch, wrong joint weights or discontinuous animation where applicable. Explain what each test detects and does not detect. Quantitative diagnostics are not independent artistic acceptance.
4. Actual browser frame time p50/p95/p99, visible triangles/draw calls, loading time and compressed transfer size, available memory measures or explicitly labelled estimates/unsupported metrics. Compare on equivalent conditions with sample counts and warm-up. Record actual GPU timing where supported and distinguish hardware rendering from software CI. Follow [client GPU architecture](architecture.md#client-gpu-and-evidence-led-performance): no numerical performance targets until representative physical-hardware measurements have been collected and reviewed; retain existing structural regression checks. No invented measurements. Record cleanup and repeated start/stop results.
5. Exact-head GitHub Actions results, unresolved limitations, reviewer status and rollback. Preserve all authority, immutable revision and independent acceptance gates; M4 hosting and M5 release acceptance remain unchanged.

## Delivery sequence

First finish and verify overlapping M2 changes. Then parallelize non-overlapping VP-01 through VP-04 and VP-10 scopes; integrate at explicit interface boundaries. Add remaining P1 work in measured increments. Owner gameplay review and independent artistic/runtime acceptance are separate from implementation and automated verification. Maintain the existing [roadmap](roadmap.md), [art direction](art-direction.md), [game design](game-design.md), [architecture](architecture.md) and [scenery](scenery.md) as governing documents; this specification adds detail rather than replacing their contracts.
