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

### Additional fixed Arctic Factory views (AFR-10)

The existing `landscape.capture` operation also accepts these already committed scene layouts and camera IDs:

| Scene | Additional fixed views |
| --- | --- |
| AF-LANDSCAPE-004 | `bay-bears`, `bay-play`, `bay-castle`, `bay-arch`, `bay-overview` |
| AF-LANDSCAPE-005 | `home-ice`, `home-far`, `home-ridge`, `home-yard`, `home-sea`, `home-overview`, `home-east`, `home-office`, `home-camp` |
| AF-LANDSCAPE-008 | `harbour-overview`, `harbour-boat`, `supply-quay-deck`, `fishing-quay`, `foot-bridge`, `south-cove`, `village` |
| AF-LANDSCAPE-006 | `office-west`, `office-roof`, `office-entry`, `office-basement`, `office-garage` |

Use the original landscape request example, replace `scene` and `camera` with a matching pair, and retain DEV, WebGPU and one of neutral-overcast, clear-daylight or golden-hour. The resolver checks the requested camera and lighting against the exact admitted commit; a camera from another scene or not yet present at that commit is rejected. This extends only fixed landscape views, not arbitrary local camera plans or the Cycles renderer. The existing 20-minute / 20 MB single-view budget, admission limits and terminal selective retrieval are unchanged. The historical six-minute measurement applies to the original landscape capture, not to these newly exposed views. New views must be rendered and inspected before making photographic or timing claims.

### Bounded multi-angle capture

For a single request to capture three fixed views, choose one of these values in the existing `camera` field:

| Scene | Camera profile | Actual cameras |
| --- | --- | --- |
| AF-LANDSCAPE-006 | office-review-three | office-front, office-west, office-roof |
| AF-LANDSCAPE-008 | harbour-review-three | harbour-overview, harbour-boat, fishing-quay |

The profile must exist at the requested main commit. All three views use the same selected lighting and verified scene, with shared-scene software WebGPU capture. The resolver binds the ordered actual case IDs by SHA-256; terminal evidence verifies every expected original. The response names each actual camera/light case, not the profile alias, for selective retrieval. A missing or failed view fails the whole request. One archive contains all three original PNGs and receipts. The 20-minute and 20 MB budgets remain unchanged; this is a bounded pilot, not a measured three-view turnaround guarantee. Do not edit an admitted profile's membership; introduce a new versioned alias instead. Single-camera requests keep their existing behavior.

### CPU Cycles photographic preview pilot

Set `backend` to `cycles` in the existing landscape capture request and choose either AF-LANDSCAPE-006 / office-front or AF-LANDSCAPE-008 / harbour-boat. The selected commit must include the pilot registry and checker. The same full isolated scene package and fixed lighting/camera are used; Blender 4.5.14 renders on the CPU at 960×540 with preview quality, 48 maximum samples, seed 1 and no metered exposure. The existing 20-minute / 20 MB limit applies. No three-view Cycles profiles yet. The preview is a lower-resolution offline reference, not a pixel-matched comparison with the 1920×1080 WebGPU output, and not photographic acceptance. Use selective retrieval with `--backend cycles` for the untouched original. Terminal verification checks the explicit CPU backend, commit, settings, scene, revision, receipt and PNG integrity; the workflow also verifies the receipt against the actual package manifest. The pilot has not yet been timed on a hosted runner.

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

## Early Frost evidence while a run is active

No additional workflow or gateway wake-up is needed. A completed capture job publishes its immutable lane archive before the final REF receipt. Use [provisional_lane.py](../evidence/provisional_lane.py) only for the current QUEUED or RUNNING Frost response. This is a separate read-only path: terminal selective retrieval and comprehensive REF verification are unchanged.

Obtain the current response from the trusted response branch, original request from its immutable request commit (the utility checks the canonical request hash), and the authenticated GitHub Actions run metadata. Obtain the complete attempt-specific jobs inventory from `GET /repos/wvsever/IceCrisis/actions/runs/{runId}/attempts/{attempt}/jobs?per_page=100` and complete artifact inventory from `GET /repos/wvsever/IceCrisis/actions/runs/{runId}/artifacts?per_page=100`, using the existing connector. If either is paginated, combine all pages preserving total_count and unique IDs. Save the original JSON documents as response.json, request.json, run.json, jobs.json and listing.json.

```sh
python remote-factory/evidence/provisional_lane.py --response response.json \
  --request request.json --run run.json --jobs jobs.json --listing listing.json \
  --backend webgpu --suite engine
```

A NOT_READY result needs no download. LANE_AVAILABLE names the exact artifact ID and successful job ID. Download only that archive through the connector. Repeat the command with `--archive lane.zip --case first/engine-spawn --out spawn.png` to invoke the existing full lane verifier and extract the original. For anatomy use suite anatomy and a case such as anatomy/pb-preview-face. Re-read the current response and Actions metadata before verification; if the request has become SUCCEEDED, use the terminal retrieval utility instead. If it has failed or expired, do not claim early evidence as successful execution.

PROVISIONAL_ORIGINAL_VERIFIED means the selected original passed the existing lane integrity and provenance checks (actual backend, admitted checkout/model/GLB/levels, expected lane cases and archive digest). The output explicitly sets executionComplete=false, does not update the ledger and makes no artistic or release decision. A later failed final receipt supersedes any implication of comprehensive success, even if an individual original was valid. No historical snapshot constitutes evidence of live early retrieval.

### Observed opportunity, 1 January 2027

[Run 53100994482](https://github.com/wvsever/IceCrisis/actions/runs/53100994482): first completed lane 06:34:11 UTC; first WebGPU lane 06:34:25; last lane 06:34:58; final receipt 06:36:25. The final receipt failed ARTIFACT_CORRUPT. Do not equate the green capture jobs with successful evidence. The 134-second first-lane gap is a historical opportunity, not a measured live provisional retrieval.

[Successful run 53048885144](https://github.com/wvsever/IceCrisis/actions/runs/53048885144): WebGPU engine job completed 31 December 2026 22:46:15 UTC, all four lanes completed 23:04:29, final successful response published 1 January 2027 01:20:08. The first-lane-to-receipt gap is 2h33m53s; the other capture lanes accounted for 18m14s of that gap. Do not attribute the entire gap to one subsystem without additional telemetry. Artifact 18364509710 (10,709,426 bytes) downloaded via connector in 3.939 s; ZIP SHA-256 verified against the successful receipt in 68 ms. The original first/engine-spawn PNG (1920x1080, 2,541,380 bytes, SHA-256 eaf1ac7c62422c20914ac86fba4b44c4a197a58e5b0634391b86c2a0025e9b55) was extracted, dimension/hash/CRC verified and written/read back in 42 ms. This was an independent local verification of historical terminal evidence, not execution of the new provisional client against an active run.

No new runner minutes, storage, credential, release change or additional scheduled polling is introduced. Early retrieval currently covers the four Frost lanes; other capture operations publish one archive and retain the terminal path until there is an evidenced need for partial retrieval.

## Reuse an existing verified capture before requesting another run

If the task permits historical evidence for **exactly the same immutable inputs**, use [reuse_existing.py](../evidence/reuse_existing.py) before creating a request branch. This is a conservative opt-in client, not automatic gateway dispatch suppression. For a fresh render, changed input, or performance benchmark, submit a normal request instead.

1. Prepare but do not commit a schema-valid draft request. Obtain the complete resolution from the existing trusted operation resolver at the intended commit (not from an agent's guessed hashes); save the `resolved` object as resolved.json. Explicitly identify the required workflow head SHA. Use the actual target checkout, not a mutable "latest" label.
2. Fetch `state/ledger.json` from the trusted `remote-factory/responses` branch as ledger.json. Run:

```sh
python remote-factory/evidence/reuse_existing.py --ledger ledger.json \
  --request draft.json --resolved resolved.json --workflow-head <40-hex-sha>
```

3. CANDIDATES are only potential hits. Fetch the candidate's exact authenticated Actions run/attempt metadata and complete artifact inventory, and repeat with `--source-id <original-request-id> --run run.json --listing listing.json`. A MISS or failed confirmation means no reusable evidence was established; proceed with normal admission if a capture is needed.
4. REUSABLE_EXISTING_EVIDENCE confirms the original successful receipt and live archive metadata, not a fresh execution and not a new verification of ZIP bytes. Re-read the original trusted response and use the existing selective retrieval utility to verify the original archive and PNG bytes before inspecting the requested screenshot. Do not copy the source receipt into a new request ID, change the receipt's stage or pretend this is a fresh GPU measurement.

The content key includes operation, base commit, every parameter (including explicit selection), complete resolver output and requested workflow head. Request/session IDs and timestamps are excluded from input equality, but the original request's canonical digest and exact run/attempt remain bound. This intentionally misses even harmless checkout changes; do not broaden equality to model hashes alone. Workflow head equality is a conservative source-code constraint, not proof that future hosted runner/browser environments would reproduce identical pixels. Expired, missing, failed, provisional, mismatched and digest-less evidence is not reusable. No retention extension, new runner, additional storage or credential is required.

### Observed reuse opportunity (1 January 2027)

The existing trusted successful Frost receipt [rf-f207e630-2cd1-4b72-8438-03e9aeaf24b3](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-f207e630-2cd1-4b72-8438-03e9aeaf24b3.json) for [run 53048885144](https://github.com/wvsever/IceCrisis/actions/runs/53048885144), attempt 1, checkout and workflow head `8c0e405aa2d9add73d40de91f8190ed8480feec4`, still had all four evidence archives available. Independently fetching the ledger, run metadata and artifact inventory in parallel and comparing the receipt's IDs, names, SHA-256 digests, byte sizes, expiry and run/head association took 448 ms through the connector. All four matched. This observation did not execute the new CLI or launch a new request. An explicit historical repeat would avoid creating another 34,037,595-byte evidence set (excluding the separate build), not eliminate existing stored bytes. The 14 canonical case identities have 8 distinct image hashes and 14,509,333 bytes of repeated original PNG payload. Do not remove repeatability witnesses or alter their manifests; local hash-based reuse and physical archive deduplication are distinct from request-level reuse.

The later failed Frost receipts at different game/selection commits share the same model hashes, but are not eligible. The successful landscape receipt has a different workflow head from its scene commit; both identities are material. No fresh capture or actual avoided dispatch was observed during this lookup.

## Optional content-addressed PNG cache

For repeated review in the same private local workspace, add `--cache /path/to/private-cache` to the selective retrieval command. The directory is disposable, user-managed and outside Git; it is not an authoritative evidence store. Use an existing private workspace or a temporary directory, never a shared untrusted directory. No cache is created unless explicitly requested and populated from a verified archive.

1. With the current trusted successful response, run `python remote-factory/evidence/retrieve_original.py response.json --case first/engine-spawn --backend webgpu --cache /path/to/private-cache`. CACHE_MISS returns the usual download plan without creating a file. Download the named archive, repeat with `--archive lane.zip --out first.png` and the same cache directory to verify and populate it.
2. For another case or review, repeat using the current trusted receipt, `--cache /path/to/private-cache --out another.png`, without an archive. CACHED_ORIGINAL_VERIFIED means the PNG bytes, SHA-256, dimensions and format were checked again against that requested case. The result retains its exact receipt and case provenance and explicitly reports archiveVerifiedThisTime=false. It does not claim the other source archive was re-downloaded or that a new execution occurred.
3. For an independent archive re-verification, provide the actual archive. Invalid cached bytes, symlinks, expired/failed receipts and existing output paths fail closed; do not silently overwrite an entry. Use a fresh cache directory if an old one is corrupted. The caller manages cache size and removes disposable copies when no longer needed; the utility performs no automatic eviction or retention extension. Cache publication is atomic on filesystems supporting local hardlinks; export files are independent copies. The cache uses a SHA-256 filename, not a mutable game or case name.

The original GitHub artifacts, repeatability witnesses, and terminal receipts remain unchanged. Identical original bytes may serve multiple distinct case identities only when each current trusted receipt independently binds that hash and dimensions. Never use cached bytes as a substitute for a fresh render or a complete archive verification.

### Measured cache witness (1 January 2027)

The original ZIP for [run 53048885144](https://github.com/wvsever/IceCrisis/actions/runs/53048885144), artifact 18364509710, was checked locally against the terminal receipt: 10,709,426 bytes, SHA-256 1ea1e52e17a16eafcf76320f83f80670a17ca8c27e2d2cc72b4ff98445220b40. Both first/engine-spawn and second/engine-spawn have 2,541,380 bytes and identical SHA-256 eaf1ac7c62422c20914ac86fba4b44c4a197a58e5b0634391b86c2a0025e9b55. Preserve both case identities. The exact standalone cache module (Git blob eba20b88eb8ebcad13df10769aff68b96a912ca7) was executed locally on the original: cold publication 41.40 ms; 20 verified cache reads and independent exports median 10.05 ms, range 7.51–150.97 ms. Every export matched the original bytes; repeated publication retained one cache entry; corrupted content was rejected. A repeat lookup can avoid transferring that 10.71 MB archive again. These are local cache measurements, not matched hosted workflow benchmarks. The integrated repository CLI and suite still require execution against the actual checkout.
