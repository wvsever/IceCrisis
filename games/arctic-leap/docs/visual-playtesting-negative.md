# VPT-01J — Negative qualification catalogue v1

Status: implementation in review; negative execution and independent acceptance are not implied by merge. Base inspected: `58ebf0da263acc752e910b8498546774ef4610cf`. Own test orchestration, classification and reproducible evidence, not application fixes, release approval or VPT-01H acceptance.

## Reproduction

Use the dedicated optional **Arctic Leap VPT negative qualification** workflow. It runs only on its own implementation paths or explicit dispatch. The browser lane uses one exact non-release legacy build and the existing qualified software Chromium settings, first WebGPU then WebGL 2. The archive lane selects an immutable unexpired artifact from the successful VPT workflow, or accepts an explicit artifact ID and backend. Both lanes retain diagnostics even when a test fails. No deployment, asset changes, production credentials, or mandatory-check policy changes.

Local browser reproduction from the exact checkout:

```sh
cd games/arctic-leap/game
npm ci --no-audit --no-fund
npm run build
npx playwright install --with-deps chromium
export HEAD_SHA="$(git rev-parse HEAD)"
GPU_CI_BACKEND=webgpu xvfb-run -a -s '-screen 0 1920x1080x24' \
  npx playwright test --config playwright.visual-capture-negative.config.mjs
GPU_CI_BACKEND=webgl2 \
  npx playwright test --config playwright.visual-capture-negative.config.mjs
```

Local archive reproduction with Python and Pillow, using the original ZIP and authenticated Actions artifact metadata for the matching artifact (not a synthetic metadata receipt):

```sh
python games/arctic-leap/game/ci/vpt_negative_artifact.py \
  --archive /tmp/original.zip --artifact-metadata /tmp/artifact.json \
  --backend webgpu --out /tmp/negative-review
```

The runner validates the unchanged baseline using the existing evidence consumer first. It copies and repacks one mutation at a time in a temporary directory, including actual PNG bytes; local envelope rebinding is deliberately labelled to reach deeper gates. It does not publish modified artifacts, forge authenticated metadata, or modify the source. It requires a modern indexed/served-build baseline and two distinct originals. A known gap, incorrect failure reason, missing test, or unexpectedly successful capture fails the qualification run; it does not count as a successful negative case. It retains a structured result and diagnostic traceback. A real fault not witnessed by the injection harness is not a pass. Browser screenshots use 640 × 360 only to keep the negative smoke bounded; genuine review ZIPs remain 1920 × 1080.

## Implemented browser catalogue

| ID | Fault | Expected classification |
| --- | --- | --- |
| J-B00 | Positive control | Actual real-browser capture succeeds |
| J-B01 | Wrong checkout | HEAD_SHA mismatch |
| J-B02 | Wrong model revision | Owner register identity mismatch |
| J-B03 | Unauthorized DEV selection without immutable commit | Selection preflight rejection |
| J-B04 | Corrupt actual intercepted bear GLB response | Served-build wrong/missing response bytes; failure receipt |
| J-B05 | Missing actual intercepted bear GLB response (404) | Served-build wrong/missing response bytes; failure receipt |
| J-B06 | Native loss of actual gameplay WebGL 2 context via WEBGL_lose_context | Context loss classified, failure receipt; not a synthetic event |

J-B04/05 modify the Playwright response boundary after fetching the real local asset and before the existing capture consumer releases it to the browser. The observed injected status and original/mutated SHA-256 are retained. The capture must reject, not load the deliberately corrupt asset. J-B06 invokes the actual context-loss extension and records the native event. It is not a WebGPU test. Explicit expected skips are not counted as coverage for the other backend.

## Implemented artifact catalogue

| ID | Fault | Expected classification |
| --- | --- | --- |
| J-A01 | Wrong receipt checkout | Capture checkout/status mismatch |
| J-A02 | Wrong requested model bytes | Model bytes mismatch |
| J-A03 | Wrong observed GLB response digest | Missing/wrong observed GLB |
| J-A04 | Wrong requested backend | Requested backend mismatch |
| J-A05 | Wrong observed frame backend | Actual backend mismatch |
| J-A06 | Missing capture case | Missing/duplicate/unexpected case |
| J-A07 | Duplicate capture case | Provenance case set mismatch |
| J-A08 | Unexpected capture case | Missing/duplicate/unexpected case |
| J-A09 | Missing PNG | Missing original |
| J-A10 | Truncated actual PNG | Hash/size mismatch |
| J-A11 | Corrupt actual PNG | Hash/size mismatch |
| J-A12 | Valid substituted original PNG from another captured case | Hash/size mismatch |
| J-A13 | Wrong PNG dimensions with re-bound inner digest | PNG format/dimensions mismatch |
| J-A14 | Incorrect recorded screenshot hash | Provenance frame mismatch |
| J-A15 | Manipulated provenance checkout | Provenance header mismatch |
| J-A16 | Unrebound transport corruption | Transport file digest mismatch |
| J-A17 | Explicit failed capture receipt | Capture failure evidence present |
| J-A18 | Unrecognized model stage | Legacy/staged identity mismatch |
| J-A19 | Wrong model revision | Provenance/staged identity mismatch |
| J-A20 | Expired artifact flag | Artifact expired |
| J-A21 | Elapsed artifact expiry | Artifact expiry passed |
| J-A22 | Inaccessible archive on disk | Missing file |
| J-C01 | Asymmetrically incomplete comparison | Missing/unexpected comparison cases |
| J-C02 | Equally empty comparison | Explicit rejection, known defect #680 |
| J-C03 | Equally incomplete comparison | Explicit rejection, known defect #680 |

J-A10/11 initially check digest rejection, not deep PNG corruption after a fully re-bound receipt. J-A12 checks substitution against the original receipt, not an attacker controlling every trusted origin. J-A22 exercises local unavailability; live expired/inaccessible GitHub API errors remain a transport-owner integration task.

## Baseline inspected during implementation

Actual source: [run 52788582746](https://github.com/wvsever/IceCrisis/actions/runs/52788582746), [artifact 18256601729](https://github.com/wvsever/IceCrisis/actions/runs/52788582746/artifacts/18256601729), checkout `69c5d69e7a43102cc9688df9e56d1587e614b50c`, WebGPU, 8,657,319 ZIP bytes, SHA-256 `8681e094306a90547e6a9b6a0ca0afd2cbb3c8dbc8bcd1993c0e2159d5a06583`. Successful source workflow, retrieved original ZIP. Local baseline inspection passed ZIP CRC, all ten transport-indexed files, five omitted-attachment mapping records and decoding four full-size PNGs (two distinct original digests). Both capture receipts contain schema 4 provenance. This is a baseline retrieval/integrity result, not an execution of the newly committed negative suite. Actual results are recorded by the workflow in `negative-results.json` and per-case `negative-result.json`, with commit/run identity and diagnostics. Do not copy anticipated results into actual-result fields.

## Outstanding fault coverage and routing

| Fault family still requiring qualification | Responsible interface |
| --- | --- |
| Authorized staged build with incorrect/unauthorized DEV/TST revision, legacy substitution, wrong actual LOD and placeholder substitution | VPT-01F / PB-11 / VPT-01L |
| Real WebGPU device loss on actual game device, unexpected fallback, actual shader compilation failure on gameplay pipelines | VPT-01B/F and GPU-09 / WG-09; reuse existing GPU-CI native probes as reference, not as proof of VPT rejection |
| Decoded texture/geometry absence, asset readiness failure, native screenshot timeout | VPT-01B/F |
| Fully rebound truncated/corrupt PNG, receipt and original substitution with all untrusted envelopes updated | VPT-01G/F, distinguish integrity from authenticity |
| Live inaccessible or expired GitHub API artifact, wrong run identity | VPT-01A/G |
| Unauthorized production diagnostic controls | VPT-01B/F, release guard owner |
| Equal incomplete comparison manifest | Existing issue #680, VPT-01G/F; negative tests intentionally fail until responsible fix lands |

Register new observed defects with their responsible workstreams after reproducing them. Do not change their production implementation in this scoped PR. VPT-01H independently evaluates evidence and coverage. None of these tests is artistic or production qualification.
