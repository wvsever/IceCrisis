# Last Bear Standing agent instructions

Read [root instructions](../../AGENTS.md), the [roadmap](docs/roadmap.md) and relevant design documents first. Reconcile active issues and PRs, pin main and work in scoped branches. Coordinate contract changes with LBS-01 before implementation; do not modify other games or shared assets without separate coordinated review.

- Mandatory native WebGPU-first Three.js WebGPURenderer and TSL; WebGL 2 compatibility only via qualified shared backend. No new legacy shaders or competing engines. Follow [Arctic Leap rendering strategy](../arctic-leap/docs/rendering-strategy.md).
- Pure fixed-step authoritative simulation; render, UI, network transport and backend must not determine outcomes. No client-authoritative damage, movement, stamina or elimination.
- Inspect and reuse Ice Race lobby, server transport, input acknowledgement and browser test patterns where compatible; do not inherit boat rules or race-specific wire format. Do not fork common infrastructure unnecessarily.
- Use only approved assets for release, pin model revisions and hashes, preserve lifecycle and provenance. No candidate promotion by implementation agents.
- Keep CI on standard GitHub Free CPU runners; distinguish software WebGPU from physical-device evidence. Record exact head, case, actual backend and capture hashes. No mandatory paid services.
- Each workstream updates its owned plan with changed interfaces, tests, evidence, limitations and handoffs. LBS-10 is independent of implementation and must not self-certify.
- No deployment, release, root CI policy change or main merge authorized by these plans.
- The game now exists. Rules of this game live here; what both games on foot need lives in [`games/common`](../common/README.md). A change there needs the tests of both games.
