# Game design

## Core loop

Choose a fictional Arctic performance pickup, start a short timed run, drift through a snowy closed-course version of the HQ parking arena, complete controlled donuts and destroy virtual charger props during valid donut combinations. Finish, compare score with coworkers, retry immediately. The humor is the unreliable chargers; all damage is simulated and reset between runs.

## Initial mode (proposed tuning)

Solo 90-second score attack; keyboard WASD/arrows, handbrake Space, reset R, pause Escape. Optional gamepad later. Chase camera with controllable steering and sufficient view of the arena. Use snow/ice traction and satisfying but readable arcade handling. Keep the HQ intact and avoid bystanders or real-world instructions.

A valid donut requires sustained movement, rotation around a local center, consistent turn direction, bounded radius and slip. Detect completed revolutions using unwrapped angle and reject stationary spinning, reversing exploits, wall grinding and repeated oscillation. Award style for smoothness, sustained control and full rotations. Only a charger destroyed during a valid donut window earns the style-linked target bonus. Count each target once. Give a clear all-targets completion bonus. A hit outside a donut can break a prop but does not award that bonus. Tune thresholds through playtesting.

Proposed score: 100 per valid full revolution, quality multiplier 1.0–2.0, 250 per unique charger destroyed in a valid donut, 500 for clearing all with eligible hits. Use integer score arithmetic and caps; freeze tuning per challenge version. No points merely for damage outside valid drifts. Display score, time, combo, target progress and best score. Results show best donut, valid rotations, charger count and total; best-donut and total-score ranks separate.

Changed on 2 January 2027 after play: one key held for the whole run used to score almost as much as good driving. Turns on one spot now wear out, new spots and chargers raise a multiplier up to five, and chargers come back. The README has the rules.

## Replayability

One-click restart, daily seeded challenge, weekly and all-time ranks, personal best, optional ghost replay and playful achievements. No mandatory multiplayer or progression grind. Keep sessions suitable for breaks.
