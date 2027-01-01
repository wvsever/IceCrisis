# AGENTS.md — IceCrisis

Rules for every agent in this repository: seven Arctic 3D games, a shared engine, two asset factories, remote execution, and the separate 2D artwork of Ice Crisis.

## Repository structure and where to read on

| Folder | What it is | Read before you work there |
|---|---|---|
| `arctic-engine/` | Shared runtime modules used by all 3D games | [Instructions](arctic-engine/AGENTS.md), [architecture](arctic-engine/docs/architecture.md) |
| `3d-factory/` | Characters, animals, their rigs, clips and fur | [Instructions](3d-factory/AGENTS.md) |
| `arctic-factory/` | Land, ice, structures, surfaces, scenes | [Instructions](arctic-factory/AGENTS.md) |
| `remote-factory/` | Remote runs with receipts | [Instructions](remote-factory/AGENTS.md) |
| `games/<game>/` | One game each, independent of the others | The `AGENTS.md` of that game |
| `docs/architecture/` | How it fits together, and [which document wins](docs/architecture/README.md#which-document-wins) | Before a change that touches two parts |
| `docs/programme/` | Who does what in the refactoring, and how far it is | Before you choose or start work |
| `assets/`, `candidates/`, `references/`, `validation/`, `tools/`, manifests | The 2D artwork | [Artwork guide](docs/artwork/agent-guide.md) |

- **A game never imports from another game, and the engine never from a game or factory.** The [integration report](docs/programme/reports/INT-01.md) records no cross-game source imports and no engine imports from games or factories; remaining engine layer exceptions are tracked in [`known.ts`](arctic-engine/tests/known.ts). Add none.
- **Look before you build.** If the engine, a factory or another game has it, move or use that. No second engine, factory, catalogue or authority.
- **Move code first, improve it after.** Both may be in one pull request if it stays readable. [How code moves](docs/architecture/migration.md).
- **Start from the latest `main`** and look at open pull requests for the same files. One purpose for each pull request.
- **Nothing is approved and nothing is released** (owner, 31 December 2026). No work waits for an approval, and any model or picture may be replaced in an ordinary pull request. This goes before every older sentence, here or elsewhere, that asks for approval. Keep what was made: masters, revisions, evidence. [Decision 0007](docs/architecture/decisions/0007-nothing-is-approved-yet.md).
- **Merging: this is a game, not aviation** (owner, 31 December 2026). Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval, and write no proof beyond that. The full suites run [once a day on `main`](docs/architecture/ci-and-regression.md); whoever sees `main` broken fixes it or reverts the change. During development this goes before every rule below that asks for more evidence, qualification or records.
- **Ask the owner only** before a public release or publication, a paid service, or destroying what neither Git nor the project files keep.
- **No large files in Git** (owner, 31 December 2026). New files over 10 MiB, more than 25 MiB in one pull request, and new `.blend` masters, archives and full capture sets go to the shared project files. Git gets a manifest with path, size, SHA-256 and origin. [Decision 0006](docs/architecture/decisions/0006-large-files-stay-out-of-git.md).
- **Say truthfully** what works and what does not. Never call something done that you did not run.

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
| PRD | Accepted reusable baseline | Promote only the exact qualified revision after applicable independent acceptance and authorized promotion. No component is in PRD today. Protect accepted bytes and dependencies; consumers may explicitly pin accepted revisions. PRD acceptance is not permission for public deployment or release. |

### Revision identity, dependency closure and evidence

- Use stable component IDs and immutable revision identifiers, with exact source and producer commits, binary/content hashes (SHA-256 where applicable), licences, generation configuration and explicit transitive dependency revisions. Track stage and acceptance through versioned registries or receipts rather than mutable filenames, directory names, latest tags or implicit fallback.
- Preserve the accepted PRD baseline while DEV and TST successors are developed. Promotion is an auditable change of stage/registry reference to the exact tested bytes or source revision, never an unqualified rebuild, overwrite or substitution. A corrected TST candidate is a new DEV revision and must be nominated and qualified again.
- Record exact-head validation, original render/image hashes and dimensions, render configuration, camera, lighting, scene seed, actual backend and relevant device/driver context; for engines also record applicable compatibility, deterministic replay, correctness and measured performance evidence. Compare candidate and accepted baseline under matched conditions. Inspect the actual output, not merely thumbnails, synthetic examples or CI summaries.
- Select DEV/TST dependencies explicitly in marked non-release builds using existing tested guards. Never silently substitute stages. Record a complete dependency closure and require qualification of changed dependencies and affected consumers before PRD promotion; a PRD component must not transitively depend on unaccepted, missing or revoked components.
- Keep acceptance records, defect decisions, supersession and revocation auditable. Fail closed on missing evidence, incompatible revisions, changed hashes or revoked dependencies. Roll back by selecting an eligible previously accepted revision and rechecking the closure, not by mutating history.
- Rendering quality is independent of stage: DEV, TST and PRD may all use full photographic-quality native WebGPU or offline reference rendering; choose resolution, effects, capture frequency and execution budgets separately. Preserve the mandatory WebGPU-first policy and truthful backend evidence.

### Agent-driven qualification and authority

- Prefer free/open-source tooling, existing producers and GitHub Actions/REF operations when authorized. Reuse verified artifacts and evidence for identical inputs, qualify affected dependency closures incrementally, and bound duplicate jobs and retries. Do not establish three separate paid infrastructures for the stages.
- Separate implementation from independent review. Agents may automate routine verification and prepare promotion proposals; do not misrepresent another session of the same identity as a distinct authorized reviewer. For DEV and TST, a second agent under the same owner account may review evidence; preserve distinct authorization requirements for PRD where applicable, 2D artwork rules, stage guards, exact-head CI and protected production authority. Escalate artistic disputes and decisions reserved to the owner.
- PRD component acceptance, PRD integrated-game acceptance and public release are separate decisions. All games remain in development; no public release is authorized. Existing Arctic Factory PRD publication remains blocked until its trusted authority and promotion mechanisms are separately approved and implemented. Do not relabel existing outputs, bypass guards or infer acceptance from merging a PR.
- [How the lifecycle applies to each kind of component](docs/architecture/lifecycle.md) is the plan for this. Extend existing lifecycle contracts, registries and selectors incrementally rather than replacing working pipelines or duplicating infrastructure. Reconcile scoped AGENTS.md files, component inventories and CI with this policy through reviewed implementation PRs. Until migration is qualified, existing release and stage-isolation guards remain binding; missing lifecycle coverage must be reported as a gap, not treated as approval. Routine DEV execution follows the proportionate controls below.

## Development-first policy — proportionate controls

Owner direction (31 December 2026): IceCrisis is an open-source game in intensive development, not safety-critical software. Optimize for gameplay, photographic visual quality, rapid experimentation and modest private expenditure. Do not turn routine development into a production certification programme.

- DEV: agents may autonomously create, modify, assemble, render, build, playtest, benchmark and inspect models, sprites, scenery, shaders, engines and game code using approved non-release paths. No per-run owner approval, production lease, formal independent acceptance or release readiness prerequisite. Failed experiments are normal; record useful results and fix failures.
- TST: nominate an immutable integrated revision when technical checks and appropriate visual evidence support comparison. A second agent may review evidence under the same owner account; do not misrepresent that as independent security identity. TST is not release approval.
- PRD: asleep until the owner plans a release. Nothing is in it and nothing waits for it. Runtime models and pictures may change in ordinary pull requests that update their hashes ([decision 0007](docs/architecture/decisions/0007-nothing-is-approved-yet.md)).
- Keep ordinary engineering safeguards: scoped branches/PRs, existing CI, source licences, exact revisions and original evidence, safe handling of credentials, bounded concurrency and spending. Use existing free GitHub resources; no paid services or runners without owner approval. Do not bypass actual security controls, execute arbitrary request-supplied commands, expose secrets or perform destructive repository operations.
- Authorized repository writers acting under the owner's GitHub account are trusted development collaborators, not mutually isolated adversarial tenants. Protect against public/fork input and malformed requests. Document residual writer risk and actual controls; do not require unavailable enterprise path rulesets, separate identities, a new mailbox repository or production-grade isolation merely for routine DEV work.

## Remote Execution Factory (REF)

State on 1 January 2027: the [gateway](remote-factory/docs/gateway.md) takes requests for pictures of Frost, of an Arctic Factory landscape and of the fixed views of the original five games and the Charge Rage pickup (Bear Left Rally is not yet in the capture allowlist): [how to ask](remote-factory/docs/agent-instructions.md). [AF-R05](docs/programme/statements/AF-R05.md) continues it. Follow the [REF specification](remote-factory/README.md), [trusted-writer decision](remote-factory/docs/intake-security-decision.md) and [implementation plan](remote-factory/docs/implementation-plan.md). Reuse Flie's Git-backed request pattern with fixed trusted-main workflow mapping, validated data-only request convention, least privilege and bounded resources. [#876](https://github.com/wvsever/IceCrisis/issues/876) holds the evidence of real requests.

Merge this policy to authorize implementation and a bounded DEV smoke execution under the stated safeguards; no separate owner approval per routine request or second production-style activation ceremony. The switch of each operation is `activation` in `remote-factory/contracts/operations.json`. Preserve mandatory CI, WebGPU-first policy, exact-revision evidence and PRD stop.

## Mandatory WebGPU-first policy for all 3D games

Owner direction (30 December 2026): WebGPU is the mandatory default rendering target for all seven 3D games and every future one in this repository. This policy applies to all agents, including visual, gameplay, asset, CI and maintenance workstreams. It does not change the separate 2D artwork contracts.

- Use Three.js `WebGPURenderer` and TSL/node materials for new rendering work. Attempt actual native WebGPU automatically on normal startup, without a debug flag, on a secure context with a qualified adapter/device. Classify initialization failures and recover or fall back safely.
- WebGL 2 is compatibility-only, never the default development target. Prefer the shared WebGL backend of WebGPURenderer where qualified. No game has a legacy renderer left. New legacy `WebGLRenderer`, `ShaderMaterial`, `RawShaderMaterial` and `onBeforeCompile` implementations are prohibited unless explicitly approved by the owner for a bounded migration exception.
- Share renderer lifecycle, TSL materials and visual components through the [Arctic Engine](arctic-engine/docs/architecture.md); keep authoritative simulation, gameplay and networking independent of backend. Reuse the Arctic Leap [rendering strategy](games/arctic-leap/docs/rendering-strategy.md) as the technical reference without importing game-specific state.
- Verify actual initialized backend and rendered frames, shader/pipeline readiness, device loss, disposal and fallback. Forced WebGPU qualification must fail if WebGPU is unavailable or falls back. Software WebGL screenshots, an API probe or requested backend flags are not WebGPU evidence. Record exact commit, actual backend and original screenshot evidence.
- Add scoped automated architecture checks against new legacy implementations and backend-specific browser tests; keep existing mandatory CI and exact-head verification intact. Use GitHub Free CPU runners where supported; explicitly report unavailable native coverage and obtain separate physical-device evidence. Do not equate software rendering with hardware performance.
- Document remaining legacy debt in the [registers](docs/programme/registers.md). No silent downgrade, parallel legacy feature development or undocumented exceptions. Preserve gameplay and security.

This is a binding development policy. All seven games try WebGPU first. The [integration report](docs/programme/reports/INT-01.md) records software WebGPU starts of the first five, and the `e2e/check.mjs` of Bear Left Rally and of Charge Rage check those two; physical-GPU performance and final appearance remain unverified. This is not PRD acceptance.

### Development phase and photographic target

Owner direction (31 December 2026): "It's all development phase for the moment. I have no release plans. I want photographic visuals that make full use of WebGPU and the Artic Factory. No limits." For all 3D games this means:

- Release gates do not hold up development. Work on the look and the games goes ahead without release approval; a release needs a new decision by the owner, and the release gates apply then.
- The target is a photographic picture from the game camera. Use what native WebGPU offers, such as compute, storage buffers, indirect draws and temporal passes. Do not leave an effect out because WebGL 2 lacks it; WebGL 2 gets a simpler picture that is still playable.
- Arctic Factory content may be used in development builds of every 3D game, at an exact revision with its hashes. Release builds keep refusing it. The [tested route for development builds](arctic-factory/docs/lifecycle.md#use-in-development-builds-of-the-games) exists for the games on foot; other games extend it and do not go around the guard.
- Advanced rendering that works and has been looked at may be on by default in development builds. Record what it costs on a real graphics card when one is available.
- Unchanged: authoritative rules and networking, readable hazards, licences and recorded sources, lossless transfer, truthful evidence, no paid services without asking, and the 2D artwork rules.

The programme for the games on foot is in [photographic visuals](docs/programme/photographic-visuals.md).

## Arctic Factory scope

The [Arctic Factory](arctic-factory/README.md) makes land, ice, structures, surfaces and scenes for all 3D games. It works, for development only. [Who makes what](docs/architecture/factories.md) divides the work with the 3D Factory. Follow [its agent instructions](arctic-factory/AGENTS.md) for all changes in that directory. No release is authorized. Root WebGPU-first and lossless binary transfer rules apply.

Owner direction (1 January 2027): all required Arctic Factory offline asset production and photographic reference rendering must execute headlessly on CPU-only Linux in Claude Code Cloud, without dedicated GPU hardware or paid external services. CPU-backed software WebGPU is explicitly permitted for compatible production operations, preview rendering and actual game verification; it is not evidence of physical GPU performance. Use existing tools and benchmark open-source reuse; preserve native WebGPU for the games and truthful separate runtime evidence. See the [CPU-first improvement programme](arctic-factory/docs/cpu-cloud-improvement.md). The orchestrator chooses agent allocation; existing factory boundaries and development-first policy remain binding.

## Arctic Leap development exception

For Arctic Leap 3D assets, the [development asset lane](games/arctic-leap/AGENTS.md#development-asset-lane-owner-directed) authorizes isolated review-only development PRs without production authority. Root 2D asset rules are unchanged. Lossless binary transfer remains mandatory.

## Scope and artwork integrity

These rules are for the 2D artwork of Ice Crisis.

- Start from the latest main commit; record the exact revision and reconcile relevant open issues and PRs before editing.
- Follow the canonical manifest for sheet paths, cell ordering, RGBA PNG, minimum dimensions, margins and unused cells.
- Keep original reference artwork immutable. Submit new or revised artwork in candidates/; only independent QA approval authorizes promotion into assets/.
- Keep each PR scoped to its assigned character, environment, UI or QA workstream. Preserve accepted assets unless a documented material defect warrants a reviewed replacement.
- Run structural validation and provide visual evidence where applicable. A structural pass is not artistic acceptance. Disclose missing frames, role ambiguity, unverified scale or other blockers.

## Binary files

Large files and new `.blend` masters [stay out of Git](docs/architecture/decisions/0006-large-files-stay-out-of-git.md). PNG, GIF, GLB and other binary files that do belong in the repository reach it byte for byte. Commit them with Git where you can. Through a connector, use the [lossless transfer](docs/artwork/agent-guide.md#mandatory-lossless-binary-transfer-into-a-pull-request): prepare with `tools/transfer_binary.py`, create the blob, compare its SHA with your own, and check the committed bytes. Never paste, retype, shorten or regenerate encoded content, and never commit Base64 text or a placeholder in place of the file.

The [artwork guide](docs/artwork/agent-guide.md) also covers publishing from Python, the ChatGPT bridge, artwork QA and smaller versions for players.
