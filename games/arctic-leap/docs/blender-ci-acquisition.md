# Shared Blender acquisition

Since AF-R01 step 1 the code is `tools/blender_archive.py`, and workflows unpack Blender with the action [`setup-blender`](../../../.github/actions/setup-blender/action.yml).

The producer, visual, source and integrated scene workflows use the same SHA-256-addressed original compressed Blender archive. A cache written by a pull request is scoped to its merge ref, so another PR cannot reuse it. On source run 52227997437 and visual run 52227997405, the same cache key missed in both jobs; the source job subsequently lost the cache reservation race. Their setup steps took 30 and 15 seconds respectively. The isolated scene setup took 19 seconds in run 52227997441.

A dedicated default-branch workflow seeds the existing cache key on relevant main pushes or explicit main dispatch. No PR trigger, elevated permissions, secrets, unverified binaries or extracted executable cache is introduced. Every existing consumer continues to verify the pinned archive before extraction; cache misses still use bounded official downloads and mismatches fail closed. There is no scheduled runner or per-PR warming job. Eviction or cache service failure does not invalidate the ordinary verified download path. A pin change must update the warmer and consumers together; the visual regression suite and warmer check their key, path and pin consistency.

The source workflow overlaps the independent bubblewrap installation and verified Blender acquisition/extraction on its existing runner. It waits for both tasks, fails if either fails, retains the existing sandbox requirements and records elapsed setup times. The archive is verified before extraction; no sandbox or source verification is skipped. The producer workflow is unchanged to avoid concurrent changes in PR #253.

Measure cache hits, acquisition and concurrent setup seconds on subsequent PRs. A default-branch cache may cost more to restore than a fast direct download; reduced repeated downloads and cache writes are the primary expected benefit. No actual speedup is claimed before observations. If the main cache is evicted, manually dispatch the warmer on main or wait for a relevant main push.
