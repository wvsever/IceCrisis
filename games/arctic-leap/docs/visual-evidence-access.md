# VPT-01G — Original visual evidence review

Follow [visual-playtesting.md](visual-playtesting.md) and [visual-playtesting-ci.md](visual-playtesting-ci.md). This is a consumer-side review tool, not a capture engine, rendering qualification or artistic approval. The existing optional workflow's seven-day retention and 200-file / 100 MiB lane limits remain unchanged. VPT-01A #664 owns artifact deduplication and workflow storage; VPT-01F owns renderer and asset diagnostics.

## Verified connector handoff (30 December 2026)

Downloaded [artifact 18238001207](https://github.com/wvsever/IceCrisis/actions/runs/52743047266/artifacts/18238001207) using the GitHub connector's workflow artifact download action. It mounted the original ZIP in the agent's working container. Archive size 16,734,973 bytes; SHA-256 `83a2420ebbff2751eda95dd4ea28350c4494a1772e828cb64864a6f4053516d8` matches the GitHub metadata. Expiration: 2027-01-06 11:46:26 UTC. ZIP CRC validation succeeded. The four original PNGs (first and second sessions, spawn and tick 2) decoded successfully at 1920 x 1080 and matched the receipt SHA-256. Opened the original first-session spawn PNG directly with the agent image viewer, without resizing or re-encoding the source file.

- Game checkout: `4feb40699df1e233194fecb12464945ec254cf55` (VPT-01B #665).
- Backend: requested/observed WebGPU in the capture receipt; low quality, daylight, steady camera, seed 20261227.
- Legacy model GLB SHA-256: `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`.
- Origin legacy revision is the GLB digest; engine's legacy model revision is a different identity (`9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad`). Do not conflate these or assume this is the adult DEV/TST model.
- Original path: `visual-capture/visual-capture.vpt.ts-repe-48db3-h-isolated-browser-contexts/vpt/first/engine-spawn.png`.
- Original PNG SHA-256: `57f14100daa40ddd5b6bbb0023a36d338e42816b34d53cd539f85a5edcf8d10d`.
- Observed pixels: rear-facing bear on cracked foreground ice, visible snow and fur shading, blue sea, a winding sequence of floes, flying fish, distant snowy mountains and icebergs, score/progress HUD. The gameplay framing does not permit facial or paw anatomy approval.

This is direct proof for the connected agent in this session, not a claim that every external agent has the same capability or that independent reviewers have accepted the image. No Git screenshot branch is required for this path.

## Consumer procedure

1. Obtain the exact run's artifact metadata using the GitHub connector (not a moving latest link). Select one exact artifact by ID, preserve its full metadata as JSON, and confirm run/head/repository and intended backend against the requested evidence. The connector's artifact download action returns a mounted ZIP, not merely a link. Do not copy temporary signed URLs into issues or manifests.
2. With Python and Pillow installed, run from the repository root:

```sh
python games/arctic-leap/game/ci/vpt_evidence.py inspect \
  --archive /tmp/original.zip --artifact-metadata /tmp/artifact.json \
  --backend webgpu --out /tmp/vpt-review
```

The current schema deliberately supports only the targeted engine witness: two explicit case IDs and two repeat sessions. It checks archive digest when provided, archive budgets, duplicate/unsafe paths, checkout, stage identities, loaded response receipt, backend, dimensions, full PNG decoding and SHA-256. It preserves original bytes in a fresh directory, creates a versioned manifest and a human-readable HTML index with relative links to originals, and generates a labelled contact sheet for navigation. Contact sheets are never the evidence originals. It rejects missing and unknown cases rather than guessing catalogue coverage. Do not substitute legacy for DEV/TST. Broader case registry and precise observed diagnostics must be coordinated with B–F before expanding this schema.

3. Open an original PNG at the indexed path using the image viewer. Record the observed scene/defect, reviewer identity, review time, run/artifact ID, original path, case ID/session, SHA-256 and exact checkout/model identity in the associated issue or PR. A tool-generated manifest always labels visual inspection NOT_ATTESTED_BY_TOOL. Report unavailable viewing explicitly.
4. For a before/after comparison, verify both ZIPs separately and preserve both original directories. Run:

```sh
python games/arctic-leap/game/ci/vpt_evidence.py compare \
  /tmp/before/manifest.json /tmp/after/manifest.json
```

Matching requires identical case/session sets, backend and configuration (including actual camera transform). The output supplies both artifact URLs, paths and SHA-256 values; a mismatch exits nonzero and is not a matched comparison. Open both originals; do not treat matching configuration or hashes as an artistic decision. This tool does not approve pixel similarity or assess rendering quality.

## Retention and escalation

Use the original artifact while it is unexpired. Keep durable text defect references in the existing issue/PR with expiry and exact provenance; expiry does not erase the finding but does prevent fresh visual verification. Prioritize a matched recapture before expiry. For agents unable to view the downloaded ZIP, first request an authorized lossless handoff of the actual original via the root AGENTS.md binary transfer protocol; verify byte count and SHA-256 after transfer and actually open it. Never paste or truncate Base64. Do not add screenshot binaries to main or canonical assets. A Git evidence branch requires separate explicit approval with byte/count/expiry limits and cleanup ownership; none is created here. No paid service or additional credential required.

## Outstanding qualification

Full catalogue schema, cross-agent capability checks, actual positive staged adult DEV/TST captures, integration with the final F/G manifest interfaces and independent matched correction review remain outstanding. The recorded connector handoff and original visual inspection are observed; CI for this tooling change and execution of the new consumer script remain to be verified separately. This does not close #646 or confer release authority.


## Transport and provenance cross-check (30 December 2026)

The consumer now verifies the VPT-01A transport index, its complete retained file set, build inventory digest and omitted attachment-to-original mappings. It checks VPT-01F provenance against the capture receipt, observed GLB response, requested and actual backend and original PNG digest. Historical archives lacking these new records remain explicitly labelled historical-index-unavailable or historical-provenance-unavailable; these labels are not full provenance qualification.

Observed connector downloads: [WebGPU](https://github.com/wvsever/IceCrisis/actions/runs/52751832549/artifacts/18241087756), [WebGL 2](https://github.com/wvsever/IceCrisis/actions/runs/52751832549/artifacts/18241508529), [earlier WebGPU](https://github.com/wvsever/IceCrisis/actions/runs/52751239199/artifacts/18241486970). All three archives passed the transport/provenance validator and all twelve original PNGs decoded at 1920 x 1080 with matching receipt SHA-256. The two WebGPU archives have four matched configurations, state hashes and PNG hashes. The WebGL 2 first-session spawn original was visually opened. These are legacy targeted witnesses, not adult staged evidence or an independent correction review.

Run the new unit fixtures from game/ci with python -m unittest -v test_vpt_transport. Twelve tests passed locally, including wrong backend, wrong observed model, wrong PNG digest, invalid attachment mapping, changed bytes and unexpected files. The full integrated consumer execution and exact-head GitHub Actions checks remain separate verification tasks.


## Comprehensive slice consumption (30 December 2026)

The consumer accepts two explicit comprehensive slices in addition to the historical targeted engine witness. For the engine repeatability witness, use `inspect --profile comprehensive --suite engine`. For the three-case VPT-01C anatomy slice, use:

```sh
python games/arctic-leap/game/ci/vpt_evidence.py inspect \
  --archive /tmp/anatomy.zip --artifact-metadata /tmp/anatomy-artifact.json \
  --backend webgl2 --profile comprehensive --suite anatomy --out /tmp/anatomy-review
```

The artifact name, exact transport index, build origin's diagnostic-camera flag, provenance and explicit case registry must agree. Comprehensive evidence cannot fall back to historical missing index or provenance. Anatomy catalogue versions 2 and 3 have a stable three-case slice; verify the exact index case/result sets, safe expected receipt and original paths, model identity, camera configuration and observed named diagnostic views. Missing or failed cases, unknown catalogue versions and other profiles/suites are rejected rather than being presented as complete. The exported manifest records the scope and catalogue limitations; preview views do not establish orthographic or neutral anatomical evidence. The full anatomy catalogue, animation and environment need separate adapters and qualification. Do not mix comparison scopes.

Observed original downloads:
- [WebGL 2 anatomy slice 18245218459](https://github.com/wvsever/IceCrisis/actions/runs/52760622325/artifacts/18245218459): archive SHA-256 `cbd1a2978f3fb298ad49e21a6c0dc6c4165336fd6c342c4a12ad81136c264417`, checkout `7b8f099c5aaa85ae4397d44a0c52f9256763cfe6`, expiry 2027-01-06 13:37:03 UTC. Three original PNGs decoded at 1920 x 1080; hashes matched capture receipts. The exact committed anatomy adapter was tested locally against this artifact and rejected four altered plans (missing case, failed case, incomplete index, unsafe PNG path). The actual left-side original was visually opened: `pb-preview-left/pb-preview-left.png` under the anatomy result directory, SHA-256 `4bdb8fe73f384b631fe5509f02b96ea3c1e559103986d8ff9825d4e7660ec7b7`. A full bear in daylight is visible with ice, water and mountain surroundings. This is the legacy approved model, not DEV/TST.
- [WebGPU comprehensive engine witness 18245695503](https://github.com/wvsever/IceCrisis/actions/runs/52760622325/artifacts/18245695503): archive digest and CRC verified; four original 1920 x 1080 PNGs decoded with matching receipt hashes. Expiry 2027-01-06 13:35:22 UTC.
- [Animation locomotion 18245700928](https://github.com/wvsever/IceCrisis/actions/runs/52760622325/artifacts/18245700928) and [environment daylight-low 18244882614](https://github.com/wvsever/IceCrisis/actions/runs/52756406180/artifacts/18244882614): archive digests and CRCs verified, but each contains zero successful originals and a browser-startup failure receipt relating to course mismatch. These are diagnostic artifacts, not valid review packages.

All four archive digests match the authenticated GitHub metadata. The complete integrated CLI and newly submitted regression suites still require execution and exact-head CI qualification. No production authorization or visual acceptance is claimed.


## Original-backed matched comparisons (30 December 2026)

For review or a durable defect reference use the original-archive comparison, rather than the earlier manifest-only convenience command. Both artifacts are independently validated by the existing evidence consumer before matching:

```sh
python games/arctic-leap/game/ci/vpt_comparison.py \
  --before-archive /tmp/before.zip --before-metadata /tmp/before.json \
  --after-archive /tmp/after.zip --after-metadata /tmp/after.json \
  --backend webgpu --out /tmp/verified-comparison
```

The report and local HTML index identify both immutable artifact IDs, expiry dates, exact checkouts, builds, model revisions, original PNG paths and SHA-256. Original PNGs are preserved without transcoding in separate before/after directories. Comparison requires matching case sets, scope, backend, complete recorded configuration, state hash, browser version and observed renderer environment. Every mismatch field is reported. A changed model is identified separately because it may be the intended variable. Decoded RGBA changed-pixel count and bounding box are descriptive, not acceptance thresholds. Unmatched comparisons still produce a report but exit nonzero; empty or invalid evidence fails. The older manifest-only command does not establish original availability, complete state agreement or renderer equivalence.

### Observed comparison witness

Downloaded [before 18253412984](https://github.com/wvsever/IceCrisis/actions/runs/52782676058/artifacts/18253412984), checkout `7d8ef2e403d1e0e1b54b67784557d89f3c3e9a29`, expiry 2027-01-06 15:40:45 UTC, archive SHA-256 `931c0d9bb7cd9a2942f01a43783ed179fc17e94c177f7eaa6312c8aca37a4779`, and [after 18256601729](https://github.com/wvsever/IceCrisis/actions/runs/52788582746/artifacts/18256601729), checkout `69c5d69e7a43102cc9688df9e56d1587e614b50c`, expiry 2027-01-06 16:13:38 UTC, archive SHA-256 `8681e094306a90547e6a9b6a0ca0afd2cbb3c8dbc8bcd1993c0e2159d5a06583`. Both archive digests matched GitHub metadata and CRC validation passed. All eight original 1920 x 1080 PNGs decoded and matched their receipt hashes. Both first-session spawn originals were visually opened.

Both runs used software WebGPU, the same legacy bear GLB, browser, settings, replay tape, resolved camera transforms and per-case state SHA-256. But the course SHA-256 changed from `eb924ab6665051c05edad0787f0e5fe35679a8a9331168b53a91d769a661a29d` to `c64577594677099e2e33b4427693d810878ffd962fddd737ba98df07187fac37`. All four matched case identities have different pixels; the first spawn difference bounding box in decoded RGB is (588, 222, 1029, 400), using zero-based, exclusive right/bottom coordinates. A course identity change must be investigated or explicitly treated as an experimental variable; it cannot establish a controlled artistic comparison. The observations do not attribute the cause of the course change or qualify a renderer regression. The new comparison module and fixtures are submitted; integrated CLI execution and exact-head CI are not yet verified.

No screenshot binaries, external hosting, production authorization or independent artistic acceptance.


## Durable, original-backed defect records

The review agent must first open the actual original PNG. The following tool captures one reviewer-reported observation and one exact original in a new local directory, without modifying or publishing any screenshot. Prepare an observation JSON file with seven nonempty strings: `reviewer`, `region`, `severity` (minor, major or critical), `observed`, `expected`, `owner` and `correction`. Use the existing issue or PR number; the command does not create or validate an issue.

```sh
python games/arctic-leap/game/ci/vpt_defect.py record \
  --archive /tmp/original.zip --artifact-metadata /tmp/artifact.json \
  --backend webgpu --session first --case engine-spawn \
  --issue 646 --observation /tmp/observation.json --out /tmp/defect-review
```

The existing bundle consumer must accept the archive first. The record requires an authenticated-source archive digest in the supplied GitHub metadata, one unambiguous original, matching PNG bytes and dimensions, and an unexpired recorded artifact. Its canonical JSON contains the exact checkout, model identity, case/session, configuration, state and build hashes, workflow attempt, archive digest, original path/size/hash, artifact expiry and the reviewer's observation. The self-digest detects accidental modification; it is **not a signature**, reviewer authentication or independent artistic acceptance. Preserve the digest in the existing issue/PR if referring to the record later. The optional local PNG copy is bounded to one image (16 MiB); no publication or repository retention is implied.

If an explicitly authorized handoff retains both the record and original PNG, verify them together:

```sh
python games/arctic-leap/game/ci/vpt_defect.py verify \
  --record /tmp/defect-review/defect.json --png /tmp/defect-review/original.png
```

The result distinguishes verified local bytes from the recorded artifact expiration. Even before expiry, availability has not been live-checked by this offline operation. If the artifact expires, the retained PNG can still be checked against a trusted record; no new record can be created from expired metadata and the remote bytes cannot be reconstructed from their hashes. Retain selected originals only with explicit authorization and the root lossless transfer rules; do not commit them to main or canonical asset directories.

### 30 December 2026 reproducibility witness

Downloaded [18272723270](https://github.com/wvsever/IceCrisis/actions/runs/52827234482/artifacts/18272723270) (checkout `244d9ae561f13f0720aab510c87c95118b43d4e5`, expiry 2027-01-06 19:52:49 UTC) and [18272279474](https://github.com/wvsever/IceCrisis/actions/runs/52827231455/artifacts/18272279474) (checkout `f7dc210d3bef544591bd0a3d2be9e8ae3c306538`, expiry 2027-01-06 19:54:50 UTC). Independent local ZIP inspection verified both GitHub archive SHA-256 values, CRCs, all transport-index file hashes, and all eight original PNG sizes, dimensions and receipt hashes. All four corresponding PNG hashes are identical; both course hashes are `c64577594677099e2e33b4427693d810878ffd962fddd737ba98df07187fac37`. The first spawn original (`9b55daf2480f208e5cf72a90451b09ce179d8837b7c6ed06452f9f3be9952f2e`) was visually opened. This is a legacy-model reproducibility witness, not a visual improvement or adult bear acceptance.

Local qualification exercised the new record and verification functions against actual decoded original bytes and independently assembled metadata from the verified archive; a sample observation referenced pale intersecting straight lines on the foreground ice as a possible material-review concern, not a confirmed defect. The sample record digest is `50c8ec87a70f1a2ba6c9931251d1d41d5ef79ca33da3363ecabf14c2dcb73d0d`. Simulated expiry preserved local byte verification while reporting expired remote evidence. Modified records and substituted originals were rejected. Nine unit tests passed locally, and the tested implementation and test Git blob hashes match the committed files. This is function-level qualification; integrated CLI execution and exact-head CI still require separate verification.


## Bounded retention inventory (30 December 2026)

Use the read-only retention planner to prioritize explicitly selected screenshot archives for an authorized lossless handoff. No periodic workflow, storage service, deletion, retention extension or Git evidence branch is introduced. This is planning, not publication.

Create a references JSON array with one entry per selected artifact, containing `repository`, `run`, `artifactId`, `checkout`, `artifactDigest` (including sha256:), `expiresAt` and `priority` (critical, major or minor). Take these exact identities from a verified evidence manifest or durable defect record (map workflowRun to run and artifactExpiresAt to expiresAt). Where multiple defects reference one artifact, consolidate them to one entry with the highest applicable priority. Do not select build archives or implicitly include every run artifact.

Retrieve an authenticated exact-run Actions artifact listing for each selected run. Prefer the GitHub connector's fetch of the run artifacts endpoint with explicit pagination. Wrap each listing in a snapshot containing repository, run, fetchedAt (actual UTC observation), total_count and artifacts. Preserve the native artifact metadata rows. A complete snapshot must include all rows; do not lower total_count to match a partial page. Snapshots older than one hour are treated as stale. The tool supports at most 100 entries per run snapshot; larger inventories cannot be asserted complete with this bounded interface.

```sh
python games/arctic-leap/game/ci/vpt_retention.py \
  --references /tmp/selected.json --snapshots /tmp/snapshots.json \
  --byte-budget 33554432 --artifact-budget 2 --warning-hours 48 \
  --out /tmp/retention-plan.json
```

The plan verifies exact run, repository identity, checkout, digest and recorded expiration against listed metadata. It distinguishes missing-from-complete-list, unknown-partial-list, stale or absent snapshots, identity mismatch, expired, expiring and available-metadata-only. The latter two do not establish that download works. It orders eligible references by severity, earliest expiry and artifact ID and admits only entries within both explicit budgets (maximum 100 selected archives and 512 MiB stored archive bytes). This is a deterministic greedy priority plan, not an optimal packing algorithm. The budget counts compressed ZIP storage, not extracted PNG bytes; existing per-lane capture and per-original handoff bounds still apply. The selected originals must be downloaded, verified, viewed as applicable, and handed off only through an explicitly authorized route. No automatic deletion or persistence; a report does not extend expiry.

Local qualification against the exact committed implementation and test blob hashes passed all 13 fixtures. A separate metadata-only exercise used the complete three-row listing for [run 52844989854](https://github.com/wvsever/IceCrisis/actions/runs/52844989854), checkout `ffe628fe0d7447dd1f2af9765d03007e081751d6`, evaluated at 2026-12-30 21:40 UTC. Two explicitly selected equal-priority test references were [WebGPU 18279466960](https://github.com/wvsever/IceCrisis/actions/runs/52844989854/artifacts/18279466960) (8,779,781 stored bytes; expires 2027-01-06 21:39:00 UTC) and [WebGL2 18279653946](https://github.com/wvsever/IceCrisis/actions/runs/52844989854/artifacts/18279653946) (9,015,935 bytes; expires 2027-01-06 21:39:08 UTC). The unselected one-day build artifact was excluded. A 16 MiB budget admitted only the earlier-expiring WebGPU archive; a 32 MiB budget admitted both (17,795,716 bytes). These are test priorities, not adjudicated defects or instructions to retain these archives. The listing exercise did not download or visually inspect these particular artifacts. Exact-head CI qualification remains outstanding.


## Explicit staged Frost review identity (31 December 2026)

The REF-05 aggregate importer and the standalone evidence commands now share the same explicit DEV selection contract. Use a selection JSON containing exactly the five immutable fields `gameCommit`, `selectionCommit`, `revision`, `glbSha256`, and `levelsSha256`, obtained from the independently trusted Factory/REF-05 resolver. Do not construct it from the candidate artifact: doing so loses the independent identity check. The CLI validates the shape and hashes, but does not itself authenticate the selection or authorize execution.

For an initial anatomy lane:

```sh
python games/arctic-leap/game/ci/vpt_evidence.py inspect \
  --archive /tmp/adult-anatomy.zip --artifact-metadata /tmp/artifact.json \
  --backend webgpu --profile comprehensive --suite anatomy \
  --selection /tmp/admitted-selection.json --out /tmp/adult-review
```

For matched before/after review, pass `--before-selection` and `--after-selection` to `vpt_comparison.py` using each independently resolved DEV selection. For a reviewer-reported defect, pass `--selection` to `vpt_defect.py record`. These options pass the exact expected game checkout and stage selection to the existing bundle verifier, which rejects a legacy substitution, wrong revision, selection commit, GLB or levels digest. Explicit selection additionally requires an authenticated-source archive digest. The exported records preserve `expectedSelection` and `selectionVerification`; `NO_EXTERNAL_SELECTION` is not proof of an admitted Frost selection. Existing legacy same-head review remains supported without these flags. No TST admission contract is added.

The GitHub workflow head can differ from the game checkout executed by a manual dispatch. Preserve both fields (`workflowHead` and `checkout`) in comparison and defect references; for retention planning, pass `workflowHead` when present. The retention tool compares the workflow head to the API listing and the game checkout to the capture artifact name. Older references without a workflow head are treated as same-head only. Stable anatomy slice catalogue versions 7 and 8 are now accepted for comparison completeness alongside versions 2–6; this does not extend the importer to other anatomy profiles or camera batches.

Validation: all 17 retention fixtures ran locally, including distinct workflow/game heads, incorrect capture name, invalid workflow head and non-capture name. The tested implementation and test Git blob hashes match the committed files. New review CLI, selection and reference-propagation fixtures are submitted; their execution and integrated staged import remain outstanding.

Independent artifact observation: downloaded [WebGPU comprehensive engine witness 18324031411](https://github.com/wvsever/IceCrisis/actions/runs/52950519782/artifacts/18324031411), checkout `e78d31039367465685227a38c486fa55cbec449c`, expiry 2027-01-07 10:50:55 UTC. Archive SHA-256 `f82fb18f4f6988ff69dfb1f7501f561d683b9b5a275a3e46cbe896d5350d4335` matched authenticated metadata; CRC, full retained-file inventory and all four original PNG byte counts, SHA-256 and 1920 × 1080 decodes verified. First-session spawn (`bf66d39acebd661adf7c9858e5a36616f22f5b82c96e73a8dab233f56e9db135`) visually opened. Both sessions report provenance schema 7 and actual WebGPU. This was an independent archive inspection, not integrated CLI execution; it is the legacy approved bear. At inspected main, original Frost registration #788 predates merged #785's automatic capture trigger; its push run list contains no VPT run. Corrected registration #886 was open when inspected. Positive adult runtime originals, full four-lane qualification, camera-batch import and independent artistic review remain outstanding. No workflow dispatch, execution authorization or stage mutation is performed by these review commands.
