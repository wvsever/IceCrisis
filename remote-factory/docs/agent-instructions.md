# How to ask for a run

For agents that can change files on GitHub but cannot start a workflow. No token, command line or approval for each request is needed. An operation works when its `activation` in [operations.json](../contracts/operations.json) on `main` is `enabled`.

1. Take the full SHA of the latest `main`. Create the branch `remote-factory/requests/<session>` from it. `<session>` is a name of your own: 4 to 64 letters, digits, `-` or `_`.
2. Add one file `factory-requests/<request id>.json` and nothing else. The ID is `rf-` and a new lowercase UUID v4. Examples: [Frost](../contracts/examples/visual-capture.request.json), [landscape](../contracts/examples/landscape-capture.request.json), [game](../contracts/examples/games-capture.request.json). For a game, `part` is a name in [views.json](../../docs/programme/baselines/views.json): all fixed views of that part, at 1280x720. In them, `sessionId` is the name of the branch, `baseCommit` the SHA of step 1, `createdAt` the time in UTC. To ask for another Frost than the one registered at that commit, add [`selection`](../contracts/request.schema.json).
3. One commit for each push, with at most four request files. Never change or remove a request file, and never force-push.
4. Read `responses/<request id>.json` on the branch `remote-factory/responses`. Timing varies with admission, runner availability, capture and evidence collection. Historical measurements and the five-minute Frost target are in [PERF-06](../../docs/programme/reports/PERF-06.md); the target is not a guaranteed turnaround. Look again later. Do not send the request a second time.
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

## Retrieve one original without the other archives

Use a successful response from the trusted response branch; do not construct your own receipt from a green workflow. The [selective retrieval utility](../evidence/retrieve_original.py) works with the existing evidence contract for Frost, landscape and game captures. With the repository Python dependencies available:

1. Save the trusted response as `response.json`. Find the exact `case` and `backend` in its `evidence.pictures`.
2. Run `python remote-factory/evidence/retrieve_original.py response.json --case anatomy/pb-preview-face --backend webgpu`. The output gives the one required artifact ID, original member path, revision, run/attempt, expected digests and expiry. Substitute the actual case/backend for other operations.
3. Use the existing GitHub connector to download only that artifact ID as a ZIP; no token or new storage is required.
4. Run the same command with `--archive downloaded.zip --out face.png` (new output path). The utility verifies the whole ZIP digest but decompresses only the requested member, checks its CRC, exact SHA-256, size and PNG dimensions, and writes the unmodified original. The result includes independent local timing measurements and the exact receipt provenance. Open the original yourself before making visual findings.

A successful retrieval verifies one original against a trusted terminal receipt; it does not independently requalify the complete execution or attest artistic acceptance. A running, failed, ambiguous or expired receipt is not accepted. The connector currently transfers a complete lane ZIP, not a byte range or individual member.

### PERF-05 selective retrieval witness

On 1 January 2027 the trusted response [rf-f207e630-2cd1-4b72-8438-03e9aeaf24b3](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-f207e630-2cd1-4b72-8438-03e9aeaf24b3.json) was SUCCEEDED for [run 53048885144](https://github.com/wvsever/IceCrisis/actions/runs/53048885144), attempt 1, checkout `8c0e405aa2d9add73d40de91f8190ed8480feec4`. Its four evidence archives total 34,037,595 bytes. The WebGPU anatomy archive (18365790214) alone is 7,087,017 bytes and took 2.499 seconds to download through the connector. A separate local verification of the selected original against the trusted receipt measured approximately 35 ms ZIP digest verification, 4 ms selective extraction, 39 ms PNG verification and 11 ms output write/readback. The original `anatomy/pb-preview-face` is 2,175,865 bytes, 1920x1080, SHA-256 `86843348d96eeae7916330b764752327d5fbbcfa4130a25833a5bd083eec7e38`. This avoids transferring 26,950,578 bytes (79.2%) versus downloading all four evidence lanes. These are one observed connector transfer and local verification, not a matched hosted benchmark of the new utility.

The newer run 53098563864 was rejected by REF with ARTIFACT_CORRUPT despite a green downstream workflow; do not use that run as a successful terminal receipt. Preserve its failure for investigation. The successful baseline also shows repeated hashes for distinct engine witness sessions and gameplay cases; retain those case identities and do not delete canonical witness originals merely because bytes match.
