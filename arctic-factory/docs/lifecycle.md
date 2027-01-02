# DEV / TST / PRD lifecycle

Status: the stage registry, resolver, TST receipts, revocations and release guard are [implemented](../contracts/README.md). The shared [registry](../contracts/registry.json) contains Frost DEV and TST nominations for the fish and engine core; no Arctic Factory scenery revision is nominated or accepted. No component is PRD. No trusted production authority or promotion mechanism exists, so every PRD request fails. Existing 3D Factory authority and production stop are unchanged. Do not reuse its receipts, credentials, claims or approval status to authorize Arctic Factory assets.

| Stage | Permitted action | Required gate |
| --- | --- | --- |
| DEV | Isolated review-only development and technical validation | Scoped ownership, licensed source, immutable source/output hashes, structural checks once implemented |
| TST | Explicit isolated test nomination of a complete immutable dependency closure | Implemented stage selector, technical qualification and packaging isolation; nomination is not visual acceptance |
| PRD | Approved runtime distribution | Separate owner authorization, trusted publication authority, independently verified technical/artistic/runtime acceptance, exact dependency closure and release guard |

Proposed paths: development/assets/<asset-id>/<revision>/ for immutable development content; TST is a receipt naming a revision, not a copied mutable asset; assets/<asset-id>/<revision>/ reserved for authorized production. Stage receipts and registry format are implemented by AF-ARCH; no placeholders in these paths. Development binaries that belong in Git use root verified lossless transfer; large files and new masters [stay out of Git](../../docs/architecture/decisions/0006-large-files-stay-out-of-git.md) and leave a manifest. Never resolve a stage by directory modification time, latest tag, missing-file fallback or user-supplied path. Explicit DEV/TST selection is permitted only in isolated non-release builds once guards exist; no default game package inclusion or automatic promotion. PRD inventory begins empty.

DEV and TST technical/artistic evidence may be reviewed by another agent using the same owner account; disclose shared identity and never claim independent security authorization. Distinct authorization requirements remain for PRD where applicable. Maintain defect and revocation records; supersede rather than mutate accepted revisions. A missing, revoked or mismatched dependency fails closed. Production activation and any shared authority design require a separate reviewed decision. A merge of these plans is not activation.

## Development-first application

Routine DEV creation, rendering, build, playtesting and iteration are authorized by the [root policy](../../AGENTS.md#development-first-policy--proportionate-controls); no per-run owner approval or production authority is needed. TST nominations require evidence and tested packaging isolation. PRD and release authorization are unchanged.

## Use in development builds of the games

Decided by the owner on 31 December 2026. It began with the two games on foot; Bear Left Rally, Charge Rage, Ice Race and Last Ice use it too. It has tests; how to use it is in the [runtime](../runtime/README.md#a-landscape-in-a-game).

- A game may load DEV content only in a build that is asked for as a development build. The ordinary default of the build command decides nothing silently: the page and the build record say which kind it is.
- The package names scene, assets, exact revisions, producer commit and the SHA-256 of every file. The game checks them before use and stops with a clear message when something is missing, wrong or revoked.
- A development build is written to `dist-development/`, never to `dist/`, and never committed. `af_contracts verify-development` checks it.
- A release build refuses all of it, as before. The exceptions are listed in the guard with their hashes: five pictures (`APPROVED`) and files that the tools calculated for one game (`LISTED`), such as the glacier front of Last Ice and the measures of its harbour. On 1 January 2027 the owner allowed these files, and added: "nothing is released yet, so all improvements are accepted". Register a new file or hash there in a pull request of its own first, because the guard on `main` checks the next one. Never word around the guard. `tests/release_guard.py` keeps its negative tests and has others for this route: marked build accepted, unmarked build refused, changed, missing or extra file refused, revoked revision refused.
- Generated packages stay out of Git.
- This changes no stage. DEV stays DEV, and PRD stays empty until a separate decision.
