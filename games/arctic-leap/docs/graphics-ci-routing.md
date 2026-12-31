# Graphics CI impact routing

Arctic Leap uses native pull-request path filters for producer, source verification,
integrated scene and visual QA. A workflow that is not triggered has **no exact-head
verification evidence**; it is not a successful synthetic or production check.

The default is to run for every Factory path, including any newly introduced or
unclassified module. The only negative patterns are exact filenames audited as
operations-only: authority, claims, acceptance record management, recovery,
readiness, and their dedicated unit tests. Structural, publication, claim,
acceptance and readiness workflows retain their existing coverage. Mixed PRs that
touch any relevant graphics or shared contract path still trigger the heavy check.
Visual QA continues to run on candidate changes. Manual dispatch is unrestricted.

The shared isolated publication adapter (`test_integrated_lifecycle.py`), its
publication and strict JSON implementation, manifests/schemas, canonical
validator, runtime packaging and all rendering/producer code remain in scope.
Root tools `publish_artwork.py`, `transfer_binary.py` and their transitive
`artwork_scope.py` are explicitly included, correcting missing triggers.

Structural CI runs `test_graphics_ci_scope.py` to enforce identical exact
exclusions, mixed-change coverage, unknown-file inclusion and a static Python
import boundary check for graphics entry points. The two explicitly non-graphics
bodies in shared fixture/acceptance modules are audited separately. This guard
cannot prove dynamic imports, subprocess references or arbitrary call reachability;
review routing whenever a shared dependency or execution path changes. Remove an
exclusion before introducing any graphics dependency on that module. Do not use
broad negative globs, workflow success as artwork acceptance, or a skipped run
as satisfying a required workflow policy.

GitHub's native path filtering has platform diff limits (including the first
3,000 changed files); keep PRs focused and explicitly dispatch full verification for
large or ambiguous diffs. If repository-level protection globally requires a
filtered workflow, reconcile that policy before relying on routing; this change
does not edit branch protection or issue-specific required-workflow policy.

## Baseline and acceptance

Producer run 52140515958 took 517 seconds. The subsequent parallel producer run
52145959114 took 713 seconds, with a 325-second scene review; these are different
revisions, not a controlled benchmark. The goal here is to eliminate the heavy
workflow executions on operations-only PRs, not to claim that triggered rendering
has become faster. Verify actual workflow inventories for operations-only and mixed
PRs and compare PR critical path, total job runtime and runner queue observations.

## Optional runtime screenshot evidence

[VPT-01](visual-playtesting.md) defines a bounded browser screenshot job: targeted captures on visual changes, a full matrix on explicit dispatch or coordinated milestones, and lightweight contract regressions for capture-code changes. Reuse existing verified builds and backend setup; do not modify mandatory check coverage, treat a skipped capture as evidence or run the full catalogue on every PR. Record exact checkout, actual backend, loaded model and capture cost; reconcile routing and required checks before implementation.

## Remote Factory routing (planned)

[REF scheduling](../../../remote-factory/docs/scheduling.md) supplements existing optional capture and build routing, not mandatory checks. Requests are typed and admitted by trusted code under bounded concurrency, runner-minute, retry and artifact budgets. Request-only commits must not trigger ordinary application CI; avoid duplicate dispatch, wake-up pushes and indiscriminate full matrices. Preserve exact-head requirements, record actual costs and qualify existing and new trigger paths before activation. REF-02/04 coordinate with graphics CI and VPT owners.
