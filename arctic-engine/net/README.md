# net
What the server and the browsers say to each other, and how a browser plays ahead.

| File | What it is |
|---|---|
| `names.ts` | Room codes, clean player names, and the codes with which the server closes a connection. For every game |
| `protocol.ts` | The messages of a room, as JSON over one WebSocket. `PROTOCOL` is the version |
| `connection.ts` | The browser's end. Comes back by itself, to the same player |
| `pilot.ts` | Prediction and correction. A game describes itself as a `Model` |

They came from `games/common/net/`; `names.ts` from Ice Race's `src/net/protocol.ts`. Ice Race uses the connection and the prediction, and has messages of its own in `games/ice-race/src/net/protocol.ts`.

A game with messages of its own gives the connection a `Talk`: how it joins, where a message has the room and the token, and how long to wait between tries. `ROOMS` is the one for the messages in `protocol.ts`.

Known limits: `connection.ts` reads the page's address and keeps the player's token in `sessionStorage` itself. The signs and colours of the players (`MARKS`) and the pings are those of the games on foot.
