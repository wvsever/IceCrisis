# Operation registry

Enable entries incrementally for DEV after focused adapter tests and reviewed integration; no per-run owner approval or production qualification prerequisite. Actual registry state is authoritative. Registry owns typed inputs, allowed games, authorization, workflow mapping, limits, verification and evidence type. No agent-supplied workflow name.

| Operation | Scope / owner |
| --- | --- |
| visual.capture | Enabled: Frost DEV, existing VPT workflow, exact game/model, bounded profile and actual backend; REF-05 |
| landscape.capture | Enabled: one fixed Arctic Factory DEV landscape view, WebGPU |
| games.capture | Enabled: fixed views of a selected game part, DEV, WebGPU |
| visual.compare | Two compatible exact selections with matched controls and preserved originals; REF-05 |
| blender.render | Existing inspection producer, immutable inputs, bounded views; REF-06 |
| model.assemble | Review-only isolated assembly, existing integration ownership, no promotion; REF-06 |
| model.validate | Existing structural and compatibility checks, no artistic acceptance; REF-06 |
| game.build | Non-release reproducible build only; REF-01/adapter owner |
| game.test | Allowlisted test suites, never arbitrary command; REF-01/adapter owner |
| performance.benchmark | Bounded existing benchmark, software vs physical hardware explicitly distinguished; later adapter |
| execution.status / execution.cancel | Existing request ID; authorized status or cancellation; REF-04 |
| artifact.list | Exact run and artifact metadata; REF-07 |

The [live registry](../contracts/operations.json) defines the enabled operations, parameters and limits. At this revision `visual.capture` accepts Arctic Leap Frost DEV only (not legacy or TST); `landscape.capture` and `games.capture` are also enabled. Frost alias resolves registered DEV; map adult-dev-initial to VPT comprehensive + catalogue_slice adult-dev-initial, both backends, fresh staged build (build_run=off), immutable game/selection SHA and revision. Keep the initial existing mapping intact until a targeted DEV witness profile is implemented and tested. Prefer the smallest useful profile thereafter; never request full matrix by default. Preserve all existing VPT guards. Operations listed under `plannedOperations` remain unavailable until their focused adapter tests pass and registry activation is merged; no separate certification programme. Adapter implementation can be parallel, but must not bypass registry.
