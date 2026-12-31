# Game design

## Experience
Realistic third-person Arctic cooperative adventure. Players control adult bears on foot, jumping, swimming, climbing and helping stranded cubs. Build cooperation around route planning, locating objectives, guiding cubs, shared warming shelters and coordinated traversal. No weapons, PvP, pushing teammates off ice or forced class assignment. Everyone can perform core interactions; optional roles are tactical preferences, not permanent classes.

## Core loop
Briefing and ready lobby -> locate rescue target -> assess hazards and plan route -> approach, reassure and guide target -> cross dangerous terrain together -> reach safe zone -> team debrief and replay. Success requires all mandatory rescue targets and active team members to reach safety, subject to explicit disconnect policy; partial rescue may be reported but never presented as full success. A mission may fail if targets become irrecoverable, team cannot continue, or hard cap is reached. Server abort is separate from failure.

## Cooperation
- Contextual assist at accessible ice edges, safe regroup, route markers and pings.
- NPC cub follows a selected nearby guide at a safe pace; guide transfer is explicit and server resolved. Avoid teleportation, arbitrary deaths and impossible recovery.
- Stamina and cold exposure are readable bounded resources; swimming and storms increase risk, resting at safe areas restores capacity. Assistance has range, duration and cooldown limits. A stranded teammate receives a rescue window; failure is a team result, not a competitive ranking.
- Fracture, current, wind and snow vary by seeded mission. Warnings are readable even at low settings, and route viability is checked before spawn. No required voice chat.
- Optional solo practice with one or more bots; bots obey same travel, assist and exposure constraints. No forced bot takeover of a connected player.

MVP: one authored mission (The Lost Cub), 2–4 human/bot slots, private rooms, a single cub, one safe destination, bounded hazards and recoverable assistance. Target 8–12 minutes, provisional 15-minute hard cap. No ranked mode, public matchmaking, persistent progression or commerce initially. Later missions are gated by MVP evidence.

## Look and feel
The way home leads from open drift ice past shelters to a rocky shore under a fjord wall, while the weather closes in. See [rendering](rendering.md). Landmarks from the Arctic Factory help to find the way without a map; the picture never reveals the cub before the rules do.
