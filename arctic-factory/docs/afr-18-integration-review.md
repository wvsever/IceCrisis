# AFR-18 — Settlement integration review

PR #1448 introduced the declarative timber pedestrian generator. This
increment connects it to the real settlement through a narrow DEV evidence
workflow, without committing invented coordinates or terrain heights.

The existing canonical Factory pipeline builds AF-LANDSCAPE-002 and
photographs the current residential collections, then samples its LOD0
terrain and producer footprints. Four explicitly exploratory route trials
are bounded to the church/residential corridor; the first generator-compatible
route produces a YAML definition and a candidate layout that preserves
the authored collections and placements. The wider 1.15 m sampling
half-width accounts for square corner landings conservatively at sample points.
It is not a continuous clearance guarantee.

In the disposable Actions checkout the candidate is temporarily installed
and the same build/clearance/package path runs with the dirty revision
recorded. No clearance exemptions. If the build succeeds, the existing
review tool captures matched overview and village images using software
WebGPU at 1280x720. The evidence artifact contains the originals, receipts,
build reports, candidate JSON/YAML, comparison and any build failure log.
No suitable route is a valid outcome; no after image is manufactured.
The authored files are restored on step exit and no generated model or
screenshot is committed. A green run alone is not photographic acceptance.

The job triggers only on its own files and can be dispatched manually.
The initial route points are authoring hypotheses, not actual door
locations. The existing generic land clearance check may reject a
multi-elevation structure; if so, inspect the reported geometry rather
than disabling validation. Remaining work includes inspecting originals,
reviewing dock connections and actual entrances, and obtaining matched
Cycles CPU reference renders.

The new workflow and focused tests were authored but have not yet been
executed in this connector session. The active main settlement remains
unchanged until actual evidence supports a reviewed candidate.
