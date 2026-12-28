# Structural CI: game-only lifecycle routing

The structural workflow remains mandatory where it previously ran. Its exact-head canonical
inventory validation, npm contract tests and graphics routing guard are unchanged. Only the
synthetic integrated candidate lifecycle, projection recovery and orphan-ref inventory suite
is routed selectively.

The classifier requires the actual checkout to match the event head. Both the merge-base to
head PR diff and the exact event base to head diff must be nonempty and contain exclusively
paths under `games/arctic-leap/game/`. Rename detection is disabled, so moves out of Factory
scope cannot masquerade as game-only changes. Unknown paths, mixed PRs, base drift outside
the game, empty diffs and manual dispatch retain the full suite. Git errors or invalid
identities fail the check rather than silently skipping. The game must not import Factory
code, as specified by AGENTS.md.

Every run retains `lifecycle-routing.json` in the structural artifact, with head/base,
merge-base, path inventory digests, decision and explicit `not-run-unaffected` when omitted.
A successful structural run does not mean omitted lifecycle tests executed or that any
artwork is accepted. The full suite remains in structural CI for relevant changes; publication
CI and its combined main verification are not changed.

## Observed baseline

Three game-only PR structural jobs (runs 52172006618, 52172004583 and 52171996888)
spent 44, 59 and 64 seconds in the integrated lifecycle step, respectively. Their complete job
times were 57, 74 and 79 seconds. Eight active visual-polish PRs changed only game paths at
the time of this investigation. This is potential runner savings, not a measured improvement
for the new routing. Base drift may require full verification even on a game-only PR.

The new classifier has real temporary Git history regression tests for pure game, mixed and
unknown files, cross-boundary renames, base drift, manual runs and invalid identities.
Manual structural dispatches are independent, while superseded PR runs retain cancellation.
