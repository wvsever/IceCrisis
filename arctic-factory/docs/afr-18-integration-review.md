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

## First actual review run and follow-up

[Run 53326753664](https://github.com/wvsever/IceCrisis/actions/runs/53326753664)
completed focused CPU tests and both baseline renders at commit
ec8f540e42d54daa29ed910668d27d648812ea7f, scene revision
r-d423b37ed757bac7608c0665cb5487f3. Artifact 18478288349 SHA-256
867e0b4a86ff080e7f3168a88db98b41bc431d9d26609ddf1ca8af90ab544e61
was checked against GitHub metadata and its ZIP CRC checked. Both original
1280x720 PNGs were opened and their digests matched their capture receipts:
overview f21625ef71413d93906556f01819ed885de9cbaf2783d12c170d53f1e7c75533;
village 2dfc4a618f60be42d703881e6da59984971c5aa64b528fa5c7203c65d7ce4e76.
Painted residential houses are diverse, but the access between rocky
snow-covered platforms remains visually unclear. The prominent tank still
competes with the church. The report returned no-route for all four
authored trials; the candidate build/capture step intentionally skipped.
No before/after improvement has been shown. The original report did not
identify why the routes failed.

The next increment reports blocked endpoints, missing terrain, low ground,
cross-relief, footprint and steep-edge rejection counts. It first tries the
same authored pairs and then samples nearby grid points up to 8 m away;
at most 16 additional pairs across the entire search are attempted. Terrain
sampling is cached and the local terrain crop is expanded accordingly.
All original slope, width and clearance thresholds remain unchanged.
These shifted endpoints are exploratory locations, not confirmed entrances.
The new tests and actual terrain rerun must still be verified.
