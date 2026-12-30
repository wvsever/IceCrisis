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
