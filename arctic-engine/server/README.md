# server
One host for the rooms of a game. Runs in plain Node without a build or an installed package.

| File | What it is |
|---|---|
| `socket.ts` | The server's end of a WebSocket (RFC 6455), with limits on size, speed and what stays unread. From Ice Race |
| `room.ts` | Lobby, bots, spectators, input queues, resume and results. Knows nothing about the rules: a game gives a `Mode` that starts a `Match` |
| `host.ts` | All rooms on one web server, with the check of version and origin and limits for each address; `serve` adds the built page |

`room.ts` and `host.ts` came from `games/common/server/`. That version was taken over Ice Race's because it checks version and origin, limits each address, closes silent connections, and ends one game and not the server after an error.

- The server alone decides what happens. Browsers send only keys.
- A player who lost the connection is waited for 20 seconds. Ice Race waits 2 and still has its own rooms.
- `tests/server/rooms.ts` holds what every game must do in these rooms. A game calls `rooms(MODE)` and `sockets(MODE)` in a test of its own.
