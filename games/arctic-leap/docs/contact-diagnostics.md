# Authored ground-contact diagnostics (issue #65)

The visual QA worker optionally reads `animations[].extras.arcticLeapContacts`
from exact validated GLB bytes. Each animation may declare up to 16 unique
skin-joint names and up to 32 ordered nonoverlapping contact intervals
per joint. Example (JSON inside a walk animation):

```json
{"arcticLeapContacts":[{"joint":"paw_front_left_contact","intervals":[[0,0.28],[0.72,1.0]]}]}
```

The joint must be a uniquely named skin joint. Its head is the intended
contact point; author an explicit marker joint at the paw sole if needed.
Times are seconds relative to the beginning of that named clip. Production
metadata requires the existing ground-center origin convention: the ground
is Blender world Z=0 after glTF Y-up import. Intervals declare intended
stationary world-space contacts, not automatically inferred gait phases.
An in-place gait without authored world-space contact intent must not
claim that its paw is planted by this method.

At native visual QA sample cadence (approximately 24 Hz), the worker reports
sample count, maximum horizontal excursion from the first observed sample,
horizontal path distance, maximum height above ground and penetration below
ground. Intervals with fewer than two observations explicitly report
insufficient samples. These values are sampled indicators, not continuous
collision, anatomy, or engine simulation. No automatic artistic acceptance,
no universal quality thresholds and no fabricated measurements when
markers are absent. Invalid markers fail closed.

The procedural GLB fixture exercises a fixed root marker and a translating
tip marker, proving that the actual Blender import/evaluated sampling
distinguishes a stationary contact from sliding/lifting. Unit tests cover
invalid metadata and numeric diagnostics. These are synthetic QA cases,
not polar bear artwork. Actual production clips need authored markers and
reviewer evaluation; self-intersection and transition testing remain separate.
