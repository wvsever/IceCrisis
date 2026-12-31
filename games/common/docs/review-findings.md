# Findings of the first review

Four review agents looked at commit a355ce5 on 31 December 2026. They work under the same account as the implementer, so this is not the independent acceptance of LBS-10 or ARC-10. "Checked" means that the implementer reproduced it as well. Nothing here is fixed yet. A finding is closed by a change with a test that fails without it.

## Network and server

| ID | Weight | Finding | Direction | State |
|---|---|---|---|---|
| N1 | critical | A WebSocket upgrade for the path `//` stops the whole server. Ice Race has the same line | Parse safely, answer 400, guard every callback | checked |
| N2 | critical | From the second round in a room on, keys are ignored for about as long as the round before took. Ice Race too | Count anew at the start and give messages a round number | checked |
| N3 | critical | An upgrade for another path keeps an unwatched socket; a reset on it stops the server | Error handler first, then 404 and close | open |
| N4 | high | Steering can stay dead for up to about 10 s after a short disconnect early in a match | The round number of N2; send no keys before `you` | open |
| N5 | high | A client that does not read lets the memory of the server grow without end, through pings or lobby messages | Close above a hard limit; count control frames | open |
| N6 | high | Aborted downloads leave files open | `stream.pipeline` | open |
| N7 | medium | 60 rooms that were left at once block new rooms for 10 minutes | Drop empty rooms soon, limits per address, close sockets that never join | open |
| N8 | medium | A lost reply after joining costs a player the bear | Accept the previous token until the first message | open |
| N9 | medium | After a stall keys are thrown away or stay late. Corrections up to 4.2 m at 150 ms with 2 % loss; without loss delay is handled well | Shorten the queue bit by bit, keep jump and act | open |
| N10 | medium | One visitor who is not ready blocks the lobby | Do not wait for watchers; let the host remove people | open |
| N11 | low | The seed can be worked out from the ice that is sent | A separate secret seed for what is to come | open |

## Arctic Rescue

| ID | Weight | Finding | Direction | State |
|---|---|---|---|---|
| R1 | high | With one active bear the cub usually cannot cross wide water: the offer to help disappears when the guide steps back beside it. This is the usual room with one person and one computer bear. 0 of 5 rescued with an idle person | Remember the crossing; let the guide help from the far edge | open |
| R2 | high | From about 10 minutes on, the cub can stand on ice without any way to the shore | Check the way from the cub's ice at every break | open |
| R3 | medium | One connected but idle player loses the mission for all | Warn, then count as away; companions take over the cub | open |
| R4 | medium | Everyone is on the shore and the mission does not end, because the cub stops too close to the edge | The cub walks on by itself | open |
| R5 | medium | Two players who hold E take the cub from each other all the time | Release E first, wait after a handover | open |
| R6 | medium | A cub that nobody finds freezes at 10:12, and nothing tells the players | A floor for its warmth, or say it | open |
| R7 | low | The cub often falls short of gaps that count as within its reach (over 1.4 m) | Stronger jump or shorter reach | open |
| R8 | low | Computer bears and the start of helping are predicted wrongly by up to 0.65 m | Send their keys; predict the work | open |
| R9 | low | A replay from keys alone can differ (2 of 38) because of a cache of gap widths | Measure the gaps at rest | open |
| R10 | low | A changed client can work out where the cub is from two calls | Draw the error from a private stream | open |

Length: the search takes only about a minute. After R1, R2 and R6: later and vaguer calls, more hiding places, and a stage in a shelter; only then a slower cub.

## Last Bear Standing

| ID | Weight | Finding | Direction | State |
|---|---|---|---|---|
| L1 | high | Little is at stake for four minutes: half of the bears that go out do so after 275 s, and in 80 matches of computer bears all eight were still in at 180 s. The planned ice areas themselves are too generous | Steeper ice table, here and in the game design; allow cracks without an easy way out sooner | open |
| L2 | high | Draws come from the rules: the last floe goes under everyone in one tick, and all have the same strength. 14 of 14 draws studied | After 235 s a cracked floe melts away during its warning. Tried by the reviewer: 2 draws in 80 instead of 15 | open |
| L3 | medium | The tests still pass when jumps cost nothing, no fish appear, resting gives nothing or the way out is ignored | Test each of these directly, and the balance over 20 seeds | open |
| L4 | low | When the last two leave in the same moment, the result names a winner that there is not | Count it as cancelled | open |
| L5 | low | The halves of a floe jump apart by up to 0.44 m when it splits | Ease the shift in | open |
| L6 | low | Drift can widen the only gap by a few centimetres beyond a leap after the warning | Check with 0.15 m to spare | open |

Found sound: equal starts, no overlapping floes, climbing out, prediction, repeatability, and standing still never wins.

## Picture and interface

| ID | Weight | Finding | Direction | State |
|---|---|---|---|---|
| P1 | high | On windows from 900 px wide every match is drawn about a quarter too narrow, until the window is resized: the menu changes the camera's aspect and nothing sets it back | Set the aspect when the menu closes; a browser check at 1280 px | checked |
| P2 | high | Whoever holds Space when the match ends presses "Back to the lobby" with it, for everyone when it is the host | Focus the heading; ignore keys until all are released | open |
| P3 | high | With a full room the result heading is scrolled out of sight | Focus without scrolling; fold the controls away in a room | open |
| P4 | medium | The alarm "The cub is in the water" is cut off at the edge of the screen | Keep the whole label inside, by its real width | open |
| P5 | medium | Render objects pile up on shared materials when ice is rebuilt or breaks, until the page is reloaded | Send `dispose` for the mesh too | open |
| P6 | medium | White text and meters on snow: contrast about 1.1 to 1.7 to 1 without the shadow | Dark plates by default, a strong alarm colour | open |
| P7 | medium | Automatic quality only goes down; a steady 30 pictures a second ends at the lowest | Let it recover; record it with the pictures | open |
| P8 | medium | Aim, prompts and calls for help are not read out; volume and leaving cannot be reached during a match | Live regions, a pause menu, wider reduced motion | open |
| P9 | low | Good sound when a fish is lost with its ice; "breaks in 0"; sinking ice looks usable; only the own bear has fur; signs are not coloured in the match; no way out after repeated loss of the graphics; no real late picture of Arctic Rescue | One small change each | open |

What looks wrong before any new asset: the vein pattern in water and snow, cracks that read as smears, icebergs cut off hard at the sea and repeated, a storm without snow or danger, shelters that are plain cones, swimmers without a waterline, and a cub that is often out of the picture.

## Tests that were too weak
The browser check plays at 800 px and so missed P1. The second round was only tested for a running clock, and the browser check stops in the lobby. No test uses the real prediction together with a room, an idle person, one active bear, or delay and loss. Each fix above brings the missing test.
