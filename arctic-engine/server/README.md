# server
One host for the rooms of a game. Runs in plain Node without a build or an installed package.

| File | What it is |
|---|---|
| `socket.ts` | The server's end of a WebSocket (RFC 6455), with limits on size, speed and what stays unread. From Ice Race |
| `room.ts` | Lobby, bots, spectators, input queues, resume and results. Knows nothing about the rules: a game gives a `Mode` that starts a `Match` |
| `host.ts` | All rooms on one web server, with the check of version and origin and limits for each address; `serve` adds the built page |

`room.ts` and `host.ts` came from `games/common/server/`. That version was taken over Ice Race's because it checks version and origin, limits each address, closes silent connections, and ends one game and not the server after an error.

## What a game may choose
A `Mode` needs `max`, `min`, `bots`, `usual` and `start`. The rest is optional, and without it a room works as the games on foot know it.

| Part | For |
|---|---|
| `courses` | A choice of courses. Browsers say which they have loaded, a game starts with whoever has, and the results are shown in the lobby |
| `marks`, `shuffle`, `watchers` | Marks that people keep; lots for the places; how many may watch |
| `wait` | How long someone who lost the connection is waited for, when silence counts as lost, how often to ping, how long an empty room stays |
| `copies` | Telling a copied browser tab from a page that was opened again |
| `keys` | Keys that are not those of a walker |
| `wire` | Messages of its own, with their own version |

## Rules
- The server alone decides what happens. Browsers send only keys.
- A player who lost the connection is waited for 20 seconds. Ice Race waits 2, because the race goes on.
- What a browser gets, its player can read. A game that lets the browser work out coming events, as Ice Race does with falling ice, tells a changed browser about them.
- `tests/server/rooms.ts` holds what every game must do in these rooms. A game calls `rooms(MODE)` and `sockets(MODE)` in a test of its own.
