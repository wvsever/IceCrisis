# Last Bear Standing agent instructions

Read [root instructions](../../AGENTS.md), the [roadmap](docs/roadmap.md) and relevant design documents first. Reconcile active issues and PRs, pin main and work in scoped branches. Coordinate contract changes with LBS-01 before implementation; do not modify other games or shared assets without separate coordinated review.

- Mandatory native WebGPU-first Three.js WebGPURenderer and TSL; WebGL 2 compatibility only via qualified shared backend. No new legacy shaders or competing engines. Follow [Arctic Leap rendering strategy](../arctic-leap/docs/rendering-strategy.md).
- Pure fixed-step authoritative simulation; render, UI, network transport and backend must not determine outcomes. No client-authoritative damage, movement, stamina or elimination.
- Inspect and reuse Ice Race lobby, server transport, input acknowledgement and browser test patterns where compatible; do not inherit boat rules or race-specific wire format. Do not fork common infrastructure unnecessarily.
- The game is in development and no release is planned. The target is a [photographic picture](../../docs/programme/photographic-visuals.md) that uses native WebGPU and the Arctic Factory fully. Development builds may use Factory content and models from the development lanes, at an exact revision with hashes; any model may be replaced in an ordinary pull request ([decision 0007](../../docs/architecture/decisions/0007-nothing-is-approved-yet.md)).
- Keep CI on standard GitHub Free CPU runners; distinguish software WebGPU from physical-device evidence. Record exact head, case, actual backend and capture hashes. No mandatory paid services.
- Each workstream updates its owned plan with changed interfaces, tests, evidence, limitations and handoffs. LBS-10 is independent of implementation and must not self-certify.
- These plans authorize no deployment, no release, no change of required checks. Routine merges follow the [root rule](../../AGENTS.md#repository-structure-and-where-to-read-on).
- The game now exists. Rules of this game live here; what both games on foot need lives in [`games/common`](../common/README.md) and moves to the [Arctic Engine](../../arctic-engine/docs/architecture.md) in [GM-04](../../docs/programme/statements/GM-04.md). A change there needs the tests of both games. Add no imports from Ice Race or Arctic Leap.
