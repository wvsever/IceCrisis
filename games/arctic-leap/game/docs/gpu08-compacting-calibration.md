# GPU-08: compacting brash baseline and hierarchical culling

The historical spatial profile compares whole-family submission against
spatial draw batches. Since per-instance compaction landed, that is no longer
the production baseline. Do not select a spatial draw-cell size using those
older triangle counts.

The live brash path now builds a static CPU hierarchy within each existing
silhouette family. Branch boxes enclose the same conservative swept instance
spheres used by the linear reference. Reject outside branches, then run the
unchanged sphere predicate in surviving leaves. Restore source order before
compacting the matrix/colour prefixes. Small families stay linear. There are
no new GPU resources, draw calls, LODs, geometry or gameplay changes.

The synthetic regression requires strictly fewer total geometric queries for
an offscreen-cluster workload. The real-course calibration compares identical
selected indices for all existing quality prefixes and four bearings per floe
on both clip-space conventions. It logs linear sphere counts, hierarchical
sphere/box counts, candidate triangles and draws. These are operation counts,
not measured frame times: box checks and mask scanning have different costs.
Physical GPU and representative CPU profiling remain necessary before making
a performance claim. No new spatial draw batches are activated.
