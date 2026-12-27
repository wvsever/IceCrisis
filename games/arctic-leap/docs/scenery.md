# Arctic Leap — scenery design and production plan

Status: proposed M2/M3 requirements, not implemented features, accepted assets or measured performance. The reference is the owner-provided greybox gameplay screenshot on 27 December 2026: convincing ocean direction, faceted icebergs and bear proxy, repetitive flat floes and sparse horizon. Preserve the existing playable loop. See [art direction](art-direction.md), [game design](game-design.md), [architecture](architecture.md), [asset pipeline](asset-pipeline.md) and [roadmap](roadmap.md).

## Visual composition

| Layer | Direction | Gameplay constraint |
| --- | --- | --- |
| Foreground | Detailed snow, ice cracks, rounded chipped edges, subtle blue ice and contact foam | Match the tested support surface and do not obscure the bear or landing cue |
| Midground | Varied playable floe silhouettes, brash ice, icebergs, fish ripples | Keep the route readable; decorative ice must not look like a safe landing |
| Background | Layered glaciers, mountains, islands and massive irregular icebergs | Atmospheric perspective, credible scale; no collision or false route cues |
| Sky and water | Polar daylight, natural shadows, restrained waves, reflection and haze | Maintain authoritative water height and contrast; quality fallback on low profile |
| Wildlife | Natural bear cub and Arctic fish; later distant seals, seabirds and whales | No decorative interference with catch timing or route |

Aim for a realistic wildlife-documentary visual language. Avoid uniformly polygonal ice, repeated shapes and spacing, plastic shine, excessive blue saturation, snow that reads as a blank white plane, or noisy details that hide gameplay. Use a consistent world scale. Camera composition should show the bear clearly and retain the current and next reachable floe, jump preview and relevant fish; test camera smoothing and clipping during charge, leap, land, swim and climb.

## Environment profiles

Daylight Frozen Wilderness is the first vertical slice. The other profiles are proposed later variants, not release requirements.

| Profile | Scenery and lighting | Readability requirement |
| --- | --- | --- |
| Frozen Wilderness | Open sea, snowy floes, glaciers, distant mountains, blue sky | High landing contrast and readable water ripples |
| Glacier Canyon | Tall glacial walls and irregular icebergs | No obstructed camera or apparent blocked route |
| Polar Sunset | Warm low-angle light and cool ice shadows | No glare hiding preview or fish |
| Northern Lights | Night sky, restrained animated aurora, moonlit ice | Maintain visible edges and HUD contrast |
| Arctic Storm | Snow drift, wind, fog and rough-looking ocean | Reduce effects or visibility loss before hiding essential cues |
| Frozen Caverns | Ice arches and blue translucent-looking formations | No camera clipping or false overhead collision |

Weather is visual-only by default. Gameplay hazards, changing collision, breaking ice and strong physical waves require separately approved simulation rules and deterministic tests. Do not mix them into M2 merely to increase visual fidelity.

## Proposed production inventory

These are long-term planning targets, not existing assets, mandatory manifest IDs, or authorization to allocate production work. Review reuse, procedural variation, performance and actual demand before approving counts.

| Family | Proposed target |
| --- | ---: |
| Iceberg silhouettes | 15 |
| Playable floe variants | 20 |
| Decorative ice fragments | 30 |
| Glacier and mountain backdrops | 10 |
| Snow material variations | 6 |
| Ice material variations | 8 |
| Water/contact effect variants | 10 |
| Weather/lighting profiles | 6 |
| Decorative wildlife variants | 8 |
| Complete scenery presets | 6 |

Start with existing canonical IDs and materials. New asset IDs, source/runtime formats, dependency declarations and composition metadata require a reviewed manifest and contract extension. Prefer instancing, controlled material variation and reusable geometry to unique high-cost meshes. Retain editable source, provenance, immutable revisions and exact runtime hashes. No unlicensed reference imagery or synthetic QA fixture may be accepted as production art.

## Deterministic composition

Use a versioned scenery configuration and an independent random stream derived from the course seed; identical game inputs must generate the same gameplay route regardless of decorative density or quality preset. Separate playable, decorative and distant assets. Preserve each playable floe's authoritative transform, support height and collision footprint; exclude decorations from landing corridors, camera paths and fish cues. Validate placement bounds, minimum clearances, clipping, resource caps and transitive dependencies before loading. Record selected exact asset revisions, configuration digest, seed and build commit. Unsupported profiles fail explicitly or use a documented safe fallback. No external runtime asset requests.

## Motion and environmental detail

Introduce effects incrementally: subtle bobbing tied to actual playable floe transforms, foam and slush at waterlines, restrained surface waves, fish ripples and splash, snow footprints and visible breath where supported. Distant wildlife, snowfall and calving are later bounded cosmetic effects. Use pooled effects, transparent-material overdraw limits and quality fallbacks. Do not invent physical contact from animation timing; trigger gameplay contact effects from authoritative events. Never move a rendered playable surface independently of its collider.

## Validation and performance

Factory evidence: use the existing exact-head [scene preview](scene-preview.md), [visual QA](visual-qa.md), asset contracts and acceptance receipts. Extend scene configurations and negative fixtures in separate tooling PRs: invalid scale, floating or penetrating floes, misleading decorative platforms, occluded landing cues, missing dependencies and conflicting revisions. Record supported measurements and coverage; an AABB diagnostic is not proof of actual contact or artistic quality.

Browser evidence: compare the same course seed, controls, camera, viewport, quality and hardware/browser before and after each change. Capture daylight establishing views and gameplay footage of approach, launch, catch, landing, swimming and recovery. Include multiple route seeds and low/medium/high quality. Verify deterministic simulation, reachable routes, collision overlays, cue visibility, no external requests, resource disposal and repeated restarts. Measure actual frame-time p50/p95/p99, visible triangles, draw calls, asset transfer size, loading duration and available memory metrics; distinguish measured values, estimates and unsupported metrics. Use the player's hardware GPU for supported rendering features and compare GPU timings where available. Establish numerical performance targets only after representative physical-hardware measurements and review, following [client GPU architecture](architecture.md#client-gpu-and-evidence-led-performance). Existing CI geometry checks are structural regression guardrails, not measured hardware performance targets. No fabricated performance or artistic acceptance.

## Workstream boundaries

Coordinate with ongoing game lighting/sky/ocean work (PR #134 at the inspected baseline), integrated scenes (#95), visual diagnostics (#65), rigged lifecycle (#64/#97), dependency and optimization (#56/#66) and acceptance (#58/#67/#71). Avoid duplicate assignments; use focused game, Factory tooling and asset PRs. The production authority stop (#60/#70) remains in force: local drafts and synthetic tests are allowed only as documented, no direct candidate publication, independent acceptance or promotion bypass. Keystone is a host for the standalone browser build, not a private 3D engine. Factory previews are not game runtime proof.

## Second visual pass — natural composition and interaction
The later 27 December gameplay reference shows stronger water, ice detail, footprints and distant scenery, but a largely linear route and repeated low flat floes remain visible. Review the current M2 PRs before further implementation (notably #197–201 at the inspected baseline). Build on their effects and scenery instead of duplicating them. Introduce seeded staggered silhouettes, varied apparent thickness, localized pressure ridges and layered glacial landmarks; retain tested landing surfaces and make brash ice unmistakably decorative. Align visible waterlines and contact foam with floe motion. Use optional low-cost submerged-ice shading and localized splash/wake effects rather than requiring expensive refraction. Progress from daylight to canyon, sunset, polar night and storm profiles only after readability and measured performance are established. See [visual polish](visual-polish.md) for sequencing and ownership.
