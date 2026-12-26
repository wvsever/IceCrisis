# Game design

## Pillars
- Convincing natural quadruped bear and cinematic Arctic ocean, not cartoon or anthropomorphic.
- Skill-based jumps, readable trajectories, short competitive sessions.
- Full 3D movement and collision; elevated third-person camera with mouse-controlled aiming.
- Desktop keyboard/mouse only. No mobile control requirements.

## Core loop
Observe nearby ice and fish, move on ice, aim and charge a jump, release, intercept a fish while airborne, land on a moving floe, repeat. A missed landing triggers swimming; climb onto reachable ice before recovery energy expires. End the run if recovery fails. Start with endless journey, then consider timed and seeded daily challenges.

## Proposed controls
WASD moves on ice and in water; mouse aims/orbits; hold/release Space charges/launches; left click attempts a catch; E climbs if near an edge; Esc pauses/releases pointer lock. Suppress gameplay controls when paused or focus is lost. No mandatory external pointer-lock access; provide a drag-to-aim fallback.

## Mechanics
- Predict launch velocity using aim and charge. Preview the actual simulated trajectory and predicted moving-platform intersection; do not promise a landing when uncertain.
- Ice floes drift and rotate; use stable floe collision geometry. Initial prototype uses predictable motion; buoyancy, cracking, melting and sliding are later features.
- Fish swim below the surface, then leap on readable arcs with splash cues; a catch requires proximity and timing, not visual overlap alone. A fish scores once.
- Swimming is recoverable; no graphic harm. Keep recovery rules visible and avoid instant failure on minor misses.
- Score combines distance, fish and streaks; prototype scoring: common fish 10, rare 50, combo capped at 4x (tuning values only). Track forward progress once, not repeated backtracking.
- Ensure generated routes have reachable landing options, and reject impossible transitions. Seed course generation for reproducible tests.

## First playable slice
One bear, ten floes, a fixed seed, daylight, one fish type, jump prediction, landing, swimming/recovery, score and restart. Exclude multiplayer, weather progression, complex ocean physics and production leaderboards initially.
