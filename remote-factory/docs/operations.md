# Operation registry

Enable entries incrementally for DEV after focused adapter tests and reviewed integration; no per-run owner approval or production qualification prerequisite. Actual registry state is authoritative. Registry owns typed inputs, allowed games, authorization, workflow mapping, limits, verification and evidence type. No agent-supplied workflow name.

| Operation | Scope / owner |
| --- | --- |
| visual.capture | Existing VPT workflow, exact game/model, bounded profile and actual backend; REF-05 |
| visual.compare | Two compatible exact selections with matched controls and preserved originals; REF-05 |
| blender.render | Existing inspection producer, immutable inputs, bounded views; REF-06 |
| model.assemble | Review-only isolated assembly, existing integration ownership, no promotion; REF-06 |
| model.validate | Existing structural and compatibility checks, no artistic acceptance; REF-06 |
| game.build | Non-release reproducible build only; REF-01/adapter owner |
| game.test | Allowlisted test suites, never arbitrary command; REF-01/adapter owner |
| performance.benchmark | Bounded existing benchmark, software vs physical hardware explicitly distinguished; later adapter |
| execution.status / execution.cancel | Existing request ID; authorized status or cancellation; REF-04 |
| artifact.list | Exact run and artifact metadata; REF-07 |

Initial implementation enables visual.capture only, for Arctic Leap DEV and authorized legacy/TST where existing contracts permit. Frost alias resolves registered DEV; map adult-dev-initial to VPT comprehensive + catalogue_slice adult-dev-initial, both backends, fresh staged build (build_run=off), immutable game/selection SHA and revision. Keep the initial existing mapping intact until a targeted DEV witness profile is implemented and tested. Prefer the smallest useful profile thereafter; never request full matrix by default. Preserve all existing VPT guards. Other operations remain unavailable until their focused adapter tests pass and registry activation is merged; no separate certification programme. Adapter implementation can be parallel, but must not bypass registry.
