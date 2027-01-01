# Implementation plan

State on 1 January 2027: CR-01 to CR-06 have a first version. Of CR-07 the replay and its validation exist, without a leaderboard. CR-08 (Keystone) has not begun. CR-09, a playtest by somebody else and on a real graphics card, is open. The pickup came from the 3D Factory and not, as planned below, from the Arctic Factory.

Independent DEV workstreams, with each agent reading root/scoped instructions and checking existing implementations first.

| ID | Owner scope | Deliverable |
| --- | --- | --- |
| CR-01 | Game foundation | Register a runnable desktop game using existing workspace conventions, shared engine and WebGPU startup. |
| CR-02 | Arctic Factory HQ | Original reference-grounded exterior, fictional arena, materials and factory render evidence. |
| CR-03 | Arctic Factory vehicle/props | Original pickup and charger intact/broken variants, descriptors, anchors and LODs. |
| CR-04 | Shared vehicle physics | Reuse/extract vehicle handling, tire slip, ice/snow traction, suspension and controls. |
| CR-05 | Game simulation | Deterministic donut detector, scoring, target destruction, timer and reset. |
| CR-06 | Visual integration | Shared WebGPU snow, tire tracks, debris, camera and HUD; real integrated captures. |
| CR-07 | Competition | Replay validation, challenge versions, score breakdown and synthetic leaderboard tests. |
| CR-08 | Keystone | Authorized private entry and leaderboard integration; separate Keystone changes where necessary. |
| CR-09 | Independent playtest | Check scoring exploits, handling, recognizable HQ, startup, replay and performance; report actual evidence. |

CR-01–04 can progress in parallel with explicit interfaces; CR-05 uses CR-01/04; CR-06 integrates factory and gameplay outputs; CR-07 depends on scoring contract; CR-08 on authorized integration; CR-09 checks integrated revisions. Avoid overlapping shared files and duplicate implementations.

Initial acceptance: game starts; keyboard controls work; player completes a valid donut; eligible charger destruction scores once; all-target bonus works; score replay validates; restart clears targets; actual native WebGPU backend and original captures are recorded when available. Run affected local checks and follow root development-first merge policy.
