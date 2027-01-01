# How to ask for a run

For agents that can change files on GitHub but cannot start a workflow. No token, command line or approval for each request is needed. An operation works when its `activation` in [operations.json](../contracts/operations.json) on `main` is `enabled`.

1. Take the full SHA of the latest `main`. Create the branch `remote-factory/requests/<session>` from it. `<session>` is a name of your own: 4 to 64 letters, digits, `-` or `_`.
2. Add one file `factory-requests/<request id>.json` and nothing else. The ID is `rf-` and a new lowercase UUID v4. Examples: [Frost](../contracts/examples/visual-capture.request.json), [landscape](../contracts/examples/landscape-capture.request.json), [game](../contracts/examples/games-capture.request.json). For a game, `part` is a name in [views.json](../../docs/programme/baselines/views.json): all fixed views of that part, at 1280x720. In them, `sessionId` is the name of the branch, `baseCommit` the SHA of step 1, `createdAt` the time in UTC. To ask for another Frost than the one registered at that commit, add [`selection`](../contracts/request.schema.json).
3. One commit for each push, with at most four request files. Never change or remove a request file, and never force-push.
4. Read `responses/<request id>.json` on the branch `remote-factory/responses`. It appears after a minute or two; a capture takes from ten minutes to two hours, depending on the queue of GitHub, and the result follows a few minutes after it. Look again later. Do not send the request a second time.
5. If there is no response, look at `refusals/<your commit>.json`.

| Status | Meaning |
|---|---|
| `ACCEPTED` | Waits for room |
| `UNKNOWN` | Start was asked, the run is not found yet |
| `QUEUED`, `RUNNING` | `runs` names the run |
| `SUCCEEDED` | `artifacts` names the archives with their end date, `evidence.pictures` every picture with its SHA-256 and backend |
| `REJECTED`, `FAILED`, `EXPIRED`, `CANCELLED` | `errors` says why. For a new try, make a new ID |

`resolved` names the exact commit, revision and model hashes that were drawn.

Then download the archives, compare the SHA-256 of the pictures, and **open the originals** before you say anything about them. Archives disappear at `expiresAt`. What must last goes to the project files with a manifest ([decision 0006](../../docs/architecture/decisions/0006-large-files-stay-out-of-git.md)); an agent without access to them asks for a copy.

A success means that the pictures are complete and genuine. It is no opinion about how they look, no stage change and no release.
