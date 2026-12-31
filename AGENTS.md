# AGENTS.md — Ice Crisis artwork repository

## Mandatory game-name verification

Before adopting a new game title, renaming an existing game, or committing public branding, agents must perform and document a name-conflict screening. This applies to every game in the repository, including open-source, unreleased and development-only games.

- Search the exact title and meaningful variations (spacing, punctuation, singular/plural, spelling, phonetic and translated variants where relevant). Search general web results, Steam, itch.io, Apple App Store, Google Play, relevant console stores and game databases such as IGDB or MobyGames. Include announced, unreleased, discontinued and independent games where discoverable. Check GitHub and relevant project/domain names for discoverability conflicts.
- Check relevant official trademark databases, including BOIP, EUIPO/TMview and WIPO, and additional target-market registers as appropriate. Record relevant goods/services and confusingly similar results, not just exact matches. A search result is preliminary screening, not legal clearance; open-source licensing does not grant trademark rights.
- Record candidate title, search date, queries, sources and direct result links, exact/similar matches, genre or audience overlap, unresolved sources and an explicit risk recommendation in the game's documentation or a linked naming issue. Distinguish no match found from a verified available name; never claim worldwide uniqueness.
- Avoid exact existing game titles and material confusion with established game brands. Escalate ambiguous findings to the owner and propose alternatives; use a clearly provisional internal codename until the owner selects a screened title. Do not incur paid search or registration costs without permission.
- Audit existing titles incrementally, before public branding or release; do not silently rename existing paths, URLs, identifiers or games. Recheck a chosen name before public release. Owner selection of a title does not itself constitute legal clearance or release approval.

## Universal DEV / TST / PRD acceptance lifecycle

Owner direction (31 December 2026): DEV, TST and PRD are **acceptance and maturity stages**, not performance, resolution, quality presets or deployment environments. Apply this lifecycle across all games, shared engines and factories. This is a normative architecture requirement, not a claim that every existing component already has a stage registry or promotion mechanism.

Scope includes original renders and reference images, sprites and 2D artwork, 3D models and LODs, textures, materials, shaders, animations and rigs, terrains and scenes, procedural generators, audio, rendering/physics/simulation engines, reusable libraries, and integrated games. A component, its producer, its render evidence and a consuming game may each have different maturity stages.

| Stage | Meaning | Required action |
| --- | --- | --- |
| DEV | Candidate under development | Agents may experiment and improve freely in authorized development lanes, maintain multiple candidates, and generate full photographic-quality evidence. Record identity, revision and provenance. |
| TST | Immutable candidate submitted for qualification | Nominate the exact revision and complete dependency closure; perform applicable technical, artistic, functional, visual and integration checks. Record original evidence, defects and independent review. Nomination and CI success alone are not acceptance. |
| PRD | Accepted reusable baseline | Promote only the exact qualified revision after applicable independent acceptance and authorized promotion. Protect accepted bytes and dependencies; consumers may explicitly pin accepted revisions. PRD acceptance is not permission for public deployment or release. |

### Revision identity, dependency closure and evidence

- Use stable component IDs and immutable revision identifiers, with exact source and producer commits, binary/content hashes (SHA-256 where applicable), licences, generation configuration and explicit transitive dependency revisions. Track stage and acceptance through versioned registries or receipts rather than mutable filenames, directory names, latest tags or implicit fallback.
- Preserve the accepted PRD baseline while DEV and TST successors are developed. Promotion is an auditable change of stage/registry reference to the exact tested bytes or source revision, never an unqualified rebuild, overwrite or substitution. A corrected TST candidate is a new DEV revision and must be nominated and qualified again.
- Record exact-head validation, original render/image hashes and dimensions, render configuration, camera, lighting, scene seed, actual backend and relevant device/driver context; for engines also record applicable compatibility, deterministic replay, correctness and measured performance evidence. Compare candidate and accepted baseline under matched conditions. Inspect the actual output, not merely thumbnails, synthetic examples or CI summaries.
- Select DEV/TST dependencies explicitly in marked non-release builds using existing tested guards. Never silently substitute stages. Record a complete dependency closure and require qualification of changed dependencies and affected consumers before PRD promotion; a PRD component must not transitively depend on unaccepted, missing or revoked components.
- Keep acceptance records, defect decisions, supersession and revocation auditable. Fail closed on missing evidence, incompatible revisions, changed hashes or revoked dependencies. Roll back by selecting an eligible previously accepted revision and rechecking the closure, not by mutating history.
- Rendering quality is independent of stage: DEV, TST and PRD may all use full photographic-quality native WebGPU or offline reference rendering; choose resolution, effects, capture frequency and execution budgets separately. Preserve the mandatory WebGPU-first policy and truthful backend evidence.

### Agent-driven qualification and authority

- Prefer free/open-source tooling, existing producers and GitHub Actions/REF operations when authorized. Reuse verified artifacts and evidence for identical inputs, qualify affected dependency closures incrementally, and bound duplicate jobs and retries. Do not establish three separate paid infrastructures for the stages.
- Separate implementation from independent review. Agents may automate routine verification and prepare promotion proposals; do not misrepresent another session of the same identity as a distinct authorized reviewer. For DEV and TST, a second agent under the same owner account may review evidence; preserve distinct authorization requirements for PRD where applicable, owner approval of registered models, 2D artwork rules, stage guards, exact-head CI and protected production authority. Escalate artistic disputes and decisions reserved to the owner.
- PRD component acceptance, PRD integrated-game acceptance and public release are separate decisions. All games remain in development; no public release is authorized. Existing Arctic Factory PRD publication remains blocked until its trusted authority and promotion mechanisms are separately approved and implemented. Do not relabel existing outputs, bypass guards or infer acceptance from merging a PR.
- Extend existing lifecycle contracts, registries and selectors incrementally rather than replacing working pipelines or duplicating infrastructure. Reconcile scoped AGENTS.md files, component inventories and CI with this policy through reviewed implementation PRs. Until migration is qualified, existing release and stage-isolation guards remain binding; missing lifecycle coverage must be reported as a gap, not treated as approval. Routine DEV execution follows the proportionate controls below.

## Development-first policy — proportionate controls

Owner direction (31 December 2026): IceCrisis is an open-source game in intensive development, not safety-critical software. Optimize for gameplay, photographic visual quality, rapid experimentation and modest private expenditure. Do not turn routine development into a production certification programme.

- DEV: agents may autonomously create, modify, assemble, render, build, playtest, benchmark and inspect models, sprites, scenery, shaders, engines and game code using approved non-release paths. No per-run owner approval, production lease, formal independent acceptance or release readiness prerequisite. Failed experiments are normal; record useful results and fix failures.
- TST: nominate an immutable integrated revision when technical checks and appropriate visual evidence support comparison. A second agent may review evidence under the same owner account; do not misrepresent that as independent security identity. TST is not release approval.
- PRD: explicit owner authorization, existing accepted-asset and release controls; no current release plan. Do not modify accepted bytes, production authority, release guards or registered approved runtime assets without the applicable approval.
- Keep ordinary engineering safeguards: scoped branches/PRs, existing CI, source licences, exact revisions and original evidence, safe handling of credentials, bounded concurrency and spending. Use existing free GitHub resources; no paid services or runners without owner approval. Do not bypass actual security controls, execute arbitrary request-supplied commands, expose secrets or perform destructive repository operations.
- Authorized repository writers acting under the owner's GitHub account are trusted development collaborators, not mutually isolated adversarial tenants. Protect against public/fork input and malformed requests. Document residual writer risk and actual controls; do not require unavailable enterprise path rulesets, separate identities, a new mailbox repository or production-grade isolation merely for routine DEV work.

## Remote Execution Factory (REF)

Follow the [REF specification](remote-factory/README.md), [trusted-writer decision](remote-factory/docs/intake-security-decision.md) and [implementation plan](remote-factory/docs/implementation-plan.md). Reuse Flie's Git-backed request pattern with fixed trusted-main workflow mapping, validated data-only request convention, least privilege and bounded resources. The priority is a real connector-initiated Frost DEV screenshot, then autonomous repeatable captures and other DEV operations.

Merge this policy to authorize implementation and a bounded DEV smoke execution under the stated safeguards; no separate owner approval per routine request or second production-style activation ceremony. Keep the current inactive executor until its implementation PR passes focused authorization, mapping, budget and smoke-readiness checks; then enable the bounded DEV route and record real evidence. No claim that a documentation merge itself activates code. Preserve mandatory CI, WebGPU-first policy, exact-revision evidence and PRD stop.

## Mandatory WebGPU-first policy for all 3D games

Owner direction (30 December 2026): WebGPU is the mandatory default rendering target for Arctic Leap, Ice Race, Last Ice and every future 3D game in this repository. This policy applies to all agents, including visual, gameplay, asset, CI and maintenance workstreams. It does not change the separate 2D artwork contracts.

- Use Three.js `WebGPURenderer` and TSL/node materials for new rendering work. Attempt actual native WebGPU automatically on normal startup, without a debug flag, on a secure context with a qualified adapter/device. Classify initialization failures and recover or fall back safely.
- WebGL 2 is compatibility-only, never the default development target. Prefer the shared WebGL backend of WebGPURenderer where qualified. Existing legacy renderers may remain temporarily to preserve playability during migration; inventory and port them rather than expanding them. New legacy `WebGLRenderer`, `ShaderMaterial`, `RawShaderMaterial` and `onBeforeCompile` implementations are prohibited unless explicitly approved by the owner for a bounded migration exception.
- Share renderer lifecycle, TSL materials and visual components between games where appropriate; keep authoritative simulation, gameplay and networking independent of backend. Reuse the Arctic Leap [rendering strategy](games/arctic-leap/docs/rendering-strategy.md) as the technical reference without importing game-specific state or unapproved assets.
- Verify actual initialized backend and rendered frames, shader/pipeline readiness, device loss, disposal and fallback. Forced WebGPU qualification must fail if WebGPU is unavailable or falls back. Software WebGL screenshots, an API probe or requested backend flags are not WebGPU evidence. Record exact commit, actual backend and original screenshot evidence.
- Add scoped automated architecture checks against new legacy implementations and backend-specific browser tests; keep existing mandatory CI and exact-head verification intact. Use GitHub Free CPU runners where supported; explicitly report unavailable native coverage and obtain separate physical-device evidence. Do not equate software rendering with hardware performance.
- Agents must reconcile active migration PRs, document remaining legacy debt, and prioritize migration before adding new renderer-dependent features. No silent downgrade, parallel legacy feature development or undocumented exceptions. Preserve gameplay, asset approvals, security, and release gates.

This is a binding development policy, not a claim that all existing games have already migrated or qualified WebGPU.

### Development phase and photographic target

Owner direction (31 December 2026): "It's all development phase for the moment. I have no release plans. I want photographic visuals that make full use of WebGPU and the Artic Factory. No limits." For all 3D games this means:

- Release gates do not hold up development. Work on the look and the games goes ahead without release approval; a release needs a new decision by the owner, and the release gates apply then.
- The target is a photographic picture from the game camera. Use what native WebGPU offers, such as compute, storage buffers, indirect draws and temporal passes. Do not leave an effect out because WebGL 2 lacks it; WebGL 2 gets a simpler picture that is still playable.
- Arctic Factory content may be used in development builds of every 3D game, at an exact revision with its hashes. Release builds keep refusing it. Until the release guard has a tested development route, that route is the first piece of work, not a reason to go around the guard.
- Advanced rendering that works and has been looked at may be on by default in development builds. Record what it costs on a real graphics card when one is available.
- Unchanged: authoritative rules and networking, readable hazards, licences and recorded sources, lossless transfer, truthful evidence, approval of registered model files by the owner, no paid services without asking, and the 2D artwork rules.

The programme for the games on foot is in [photographic visuals](games/common/docs/photographic-visuals.md).

## Arctic Factory scope

The separate [Arctic Factory](arctic-factory/README.md) provides the planned shared environment asset development pipeline. Follow [its agent instructions](arctic-factory/AGENTS.md) for all changes in that directory. Existing 2D and 3D Factory inventories, approval rules and production authority remain unchanged. Review-only development must follow the Arctic Factory lifecycle; no production activation or release authorization is implied by these plans. Root WebGPU-first and lossless binary transfer rules apply.

## Arctic Leap development exception

For Arctic Leap 3D assets, the [development asset lane](games/arctic-leap/AGENTS.md#development-asset-lane-owner-directed) authorizes isolated review-only development PRs without production authority. Root 2D asset rules are unchanged. Lossless binary transfer remains mandatory.

## Scope and artwork integrity

- Start from the latest main commit; record the exact revision and reconcile relevant open issues and PRs before editing.
- Follow the canonical manifest for sheet paths, cell ordering, RGBA PNG, minimum dimensions, margins and unused cells.
- Keep original reference artwork immutable. Submit new or revised artwork in candidates/; only independent QA approval authorizes promotion into assets/.
- Keep each PR scoped to its assigned character, environment, UI or QA workstream. Preserve accepted assets unless a documented material defect warrants a reviewed replacement.
- Run structural validation and provide visual evidence where applicable. A structural pass is not artistic acceptance. Disclose missing frames, role ambiguity, unverified scale or other blockers.

## Mandatory lossless binary transfer into a pull request

Use the Git Database Blob API for PNG, GIF and other binary artifacts whenever working through the GitHub connector. Do not send binary content to a text-only create/update-file operation, commit a Base64 text file in place of a PNG, substitute an image description or placeholder, or reconstruct artwork from a thumbnail. Do not manually retype, truncate or regenerate encoded content. The actual generated bytes are the source of truth.

### 1. Prepare locally using Python

Use the dependency-free helper tools/transfer_binary.py (Python 3.10+). Validate the generated file itself before transfer. For example:

```sh
python tools/transfer_binary.py hash /tmp/consultant-a.png
python tools/transfer_binary.py prepare /tmp/consultant-a.png --out /tmp/consultant-a.blob.json
```

The helper reads the file in binary mode, records byte length, SHA-256 and Git blob SHA-1, and writes the exact Base64 payload with encoding="base64". Git hashes the header and original bytes, not the Base64 string:

```python
data = path.read_bytes()
content = base64.b64encode(data).decode("ascii")
expected_sha = hashlib.sha1(f"blob {len(data)}\0".encode("ascii") + data).hexdigest()
```

Repeat for every actual PNG, GIF or other binary artifact. Keep payload files outside the repository. Never commit temporary JSON payloads, tokens or local credentials. Never print multi-megabyte payloads into conversational context. Use the bounded private Files-to-connector bridge described below when isolated.

### 2. Create and verify each Git blob

With the GitHub connector, call its create_blob action for wvsever/IceCrisis with the complete content value from the Python payload and encoding="base64". Equivalent REST operation:

```text
POST /repos/wvsever/IceCrisis/git/blobs
{"content":"<complete Python-generated Base64>","encoding":"base64"}
```

Where direct authenticated GitHub API access is available, the helper can upload the blob and verify the response in one operation using an existing GH_TOKEN or GITHUB_TOKEN environment variable:

```sh
python tools/transfer_binary.py upload /tmp/consultant-a.png --repo wvsever/IceCrisis
```

No separate token is needed when using the connected GitHub tool. Never expose a token in command arguments, output, committed files or conversational messages.

For connector uploads, verify against the exact SHA returned by GitHub:

```sh
python tools/transfer_binary.py verify /tmp/consultant-a.png --sha "$RETURNED_SHA"
# Alternatively save the actual REST or connector response JSON and verify it:
python tools/transfer_binary.py verify /tmp/consultant-a.png --response /tmp/blob-response.json
```

A mismatch, missing SHA, partial payload or failed upload is a hard stop for that artifact. Re-read the original file and retry the exact bytes if appropriate. Do not construct a tree containing unverified blob IDs. Do not claim successful transfer if only an encoded file or local image exists. If the connector cannot accept the complete payload, explicitly report the transfer blocker; do not silently substitute content.

### 3. Create a dedicated tree and commit

- Resolve the current intended base commit and its actual Git tree SHA (GitHub REST GET /repos/{owner}/{repo}/git/commits/{commit_sha} exposes tree.sha). Keep the pinned commit as the parent. For connector actions, use their documented base-tree input semantics; do not assume a commit SHA is always interchangeable with a tree SHA.
- Create a tree based on that tree, preserving unrelated files. Include entries only for the assigned artifact paths and explicitly scoped review evidence or text changes.
- For each binary entry use its verified blob SHA, type="blob", mode="100644" and exact repository-relative path, for example candidates/characters/consultant-a.png. Never use a fresh empty tree for an existing repository.
- Create the Git commit with the resulting tree SHA and the pinned base commit as its parent. Do not modify or force-push main.
- Create a dedicated branch reference pointing to the new commit. If the working branch already exists, first reconcile its current head and use a non-force or expected-head-guarded update. Never overwrite another agent's branch.

### 4. Verify the committed bytes and open the PR

Fetch each committed path at the new commit SHA and verify its Git blob SHA matches the local expected SHA. Where bytes can be retrieved, Base64-decode them and compare byte length and SHA-256 as well. Verify the branch head and changed paths before opening or updating the dedicated PR against main. If a PR already exists for the work, reconcile it instead of creating duplicates.

Include source/base revision, binary paths and verified blob SHAs, validation results, visual evidence and any unresolved limitations in the PR description. Link the relevant issue; do not close a broader QA issue merely because a single workstream is submitted. Never promote unapproved artwork.

The Python helper performs preparation, blob upload (optional direct API), and SHA verification. Tree/commit/ref/PR operations are intentionally separate so an agent can use the authorized GitHub connector and check the scope at each step. A blob creation alone is not a PR or proof of inclusion in the repository tree.

## GitHub connector-first publication and Actions fallback

Agents must use the GitHub connector for repository access, branch and workflow creation, PR creation or updates, and verification. When isolated Python cannot directly upload, first use the bounded Files-to-connector bridge below. Use a dedicated temporary GitHub Actions build branch for artwork already accessible to the runner or reproducible pixel processing; runner access alone cannot retrieve sandbox-generated files. Inside the trusted runner only, use GitHub's automatically issued job token (`github.token`, exposed to Python as `GITHUB_TOKEN`) with `contents: write` and no PR write permission to generate or retrieve the actual full-resolution artwork, validate it, publish verified Git blobs and create or safely update the scoped candidate branch. Agents must never request, extract or handle credentials. Verify SHA-1, SHA-256, byte readback and committed paths; then create or update the draft PR through the connector. Keep temporary workflows off main and out of artwork PRs. Never substitute unavailable artwork or claim publication before verification. See [PR #27](https://github.com/wvsever/IceCrisis/pull/27) and [successful run 51859061217](https://github.com/wvsever/IceCrisis/actions/runs/51859061217) for the tested binary publication route; the PR was opened through the connector.

## Batch publishing from an authenticated Python environment

Use `tools/publish_artwork.py` to publish one or more complete character pairs, explicit environment/UI sheets and scoped review evidence in one verified branch transaction. It discovers an existing GH_TOKEN/GITHUB_TOKEN or authenticated GitHub CLI session; it does not print credentials. Run from a trusted environment that has both the actual local files and authorized GitHub API access. A chat connector alone does not provide Python credentials. The separate bounded Files-to-connector bridge below can transport exact sandbox-generated files without them.

Example (replace the pinned revisions with the current inspected main and draft head; reconcile stale branches first):

```sh
python tools/publish_artwork.py \
  --role colleague --branch artwork/colleague-review-draft \
  --expected-main MAIN_COMMIT --pr 23 --expected-head PR_HEAD \
  --title "Publish colleague candidate artwork" \
  --notes "Independent visual QA outstanding" \
  --file candidates/characters/colleague-a.png=/local/colleague-a.png \
  --file candidates/characters/colleague-b.png=/local/colleague-b.png \
  --file validation/colleague/walk.gif=/local/walk.gif \
  --file validation/colleague/swim.gif=/local/swim.gif \
  --dry-run
````

Remove `--dry-run` only after local structural validation, review of the paths and hashes, and verification of authenticated access. Omit both `--pr` and `--expected-head` for a new dedicated artwork branch. For interrupted branch-only publication, inspect the existing branch and retry with its exact `--expected-head`; use `--pr` only for an existing draft to be verified, not modified. The publisher verifies the full bytes retrieved from the blob API, then verifies committed tree paths and branch head; PR writes are connector-only. It restricts destinations to the assigned character candidates and validation directory. It does not merge or promote artwork. Signature checks and hashes are not sprite validation; continue to use the manifest validator and independent QA. The API sequence is not globally atomic: if a request fails after branch creation/update, inspect the remote branch and PR before retrying. Never force-push to recover.


## Look at the artwork before and after publishing

Before publishing, run this on the actual files; nothing has to be committed:

```sh
python tools/artwork_findings.py /local/lead-a.png /local/lead-b.png --out /tmp/look
```

It reports see-through patches and rims, torn ice edges, a sheet B with a shorter bear, and swimmers that are too small. It also writes every sheet at full size on dark and magenta. Open those views: the small previews hide defects.

**Artwork QA** reports the same findings on the job page and as annotations, so they can be read without downloading the evidence. A finding is a warning, not a failure: correct the frame, or say in the PR why it is right. The same picture under two role names is an error.

The tool does not see the wrong bear or outfit, seams, blotches, emblems, broken limbs or a poor walk. Check those by eye. No findings is not approval.

After an Artwork Transfer Import the checks start by themselves on the published branch. Do not push an empty or identical commit to start them; if they did not start, run the workflow by hand on that branch.

## Exact-head Artwork Factory QA

Run the repository's read-only GitHub Actions workflow **Artwork QA** on every PR. It checks out the precise PR head (not the synthetic merge commit), infers character roles and canonical environment/UI sheets from changed paths or known validation groups, rejects evidence-only submissions and missing A/B pairs, runs the canonical structural check for each targeted sheet, measures opacity/anchors, and generates walking, swimming and complete GIFs at representative desktop/mobile cell sizes. Cross-role contact sheets identify the source folder and hashes; they are simulations, not runtime captures. Evidence is uploaded as a workflow artifact keyed by the exact commit. No write permission, automatic promotion, or artwork approval is granted to CI. Changed final asset paths are also structurally checked; unknown artwork paths and changed immutable reference images fail closed. Environment sheets get deterioration GIFs and UI sheets get contact sheets. An unrelated tooling PR runs tests and inventory without imposing a full-corpus completeness gate. Inventory includes missing sheets; use the repository-wide validator for release readiness.

For a local checkout with exact committed files:

```sh
python -m pip install -r requirements.txt
python tools/artwork_factory.py --expected-head "$(git rev-parse HEAD)" --role lead --role project-manager --out /tmp/ice-qa
python tools/retrieve_artwork.py --commit FULL_COMMIT_SHA --path candidates/characters/lead-a.png --out /tmp/lead-a.png
```

The retrieval script also accepts --repo wvsever/IceCrisis for an authenticated REST environment. It verifies the actual Git object hash and prints SHA-256 without overwriting an existing output file.

The batch publisher now performs canonical structural validation of the actual local bytes even in dry-run mode (install Pillow first), reuses verified content-addressed blobs, and avoids redundant commits for identical retries. The publisher itself does not move bytes out of an isolated Python sandbox; use the bounded Files-to-connector bridge below to stage those bytes for the authenticated runner. Do not copy/truncate large Base64 strings. If a previous attempt created a branch but failed to open the PR, inspect the branch and its exact tree before recovering the PR; never force-push. Existing branch updates use a pinned head check plus non-force update; GitHub REST does not supply a true compare-and-swap lease for this endpoint.

CI artifacts are evidence for review, not committed replacement binaries. Where a PR requires permanent previews, publish the downloaded exact-head artifact bytes with the authorized publisher after checking their report and hashes. Do not mistake a successful structural check for independent artistic acceptance.

## Scoped branch publication

Repeat `--role` for multi-role pairs (e.g. `--role lead --role project-manager`) or `--sheet environment/floes-tall.png --sheet environment/berg-tall.png` for non-character work. Supply all declared candidate files. The publisher always operates branch-only; it never creates or updates PRs. Use its verified JSON receipt with the GitHub connector. Repeat after interruption only with the inspected expected head. No automatic force or promotion. Non-force REST ref update plus pre/post head checks prevents normal competing forward commits from being overwritten, but REST does not provide an atomic compare-and-swap lease for branch rewinds. Manual QA can request `--sheet environment/floes-tall.png` explicitly. Structural acceptance is not artistic or runtime approval.

The publisher checks its local manifest Git blob against pinned main before writing any blob; previously committed in-scope review scripts/logs are preserved but cannot be supplied as publication inputs. Retrieval refuses symlinks, executable files, and text/LFS pointers masquerading as PNG/GIF/JPEG binaries.

## ChatGPT sandbox file-to-connector bridge (preferred when isolated)

The missing binary handoff has a tested solution: prepare bounded Base64 text payloads in Python, upload the exact payload files privately to ChatGPT Library, and use Code Mode to pass the Files read result directly to GitHub create_blob without exposing the payload to the model. Follow [docs/chatgpt-artwork-transfer.md](docs/chatgpt-artwork-transfer.md) and use tools/chatgpt_transfer.py plus tools/chatgpt_transfer_connector.js. Prefer the chunked inbox route for new artwork; it verifies each 384 KiB part and delegates full-byte reassembly and scoped publication to Artwork Transfer Import. Do not substitute regenerated art. Do not claim completion until the authenticated importer publishes and verifies the exact candidate bytes. Direct authenticated Python remains valid. The new importer requires this tooling to be merged before ordinary transfer branches can use it.

## Runtime artwork derivatives

Keep canonical PNG masters unchanged. Use `tools/optimize_artwork.py` and the read-only Runtime artwork optimization workflow to build provisional mobile, desktop and HiDPI derivatives as CI artifacts, not tracked artwork. See [docs/runtime-artwork.md](docs/runtime-artwork.md). Final-only is the default; candidate-preview is explicitly review-only. The private engine's runtime contract must be verified before deployment. Do not weaken the master validator or promote candidates through optimization.
