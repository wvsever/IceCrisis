# One lifecycle for every kind of component

The root [AGENTS.md](../../AGENTS.md#universal-dev--tst--prd-acceptance-lifecycle) says what DEV, TST and PRD mean. This page says how that is applied without slowing down work.

**In short: everything is DEV unless a record says otherwise.** DEV needs no form, lease or approval. The stage says how far something has been accepted. It says nothing about picture quality, speed or where it runs.

## Today

| Part | What exists | Records |
|---|---|---|
| Polar bear | `polar_bear_stages.cjs`, for this one ID | DEV points to `e2b7ec16…`. TST and PRD are empty; PRD always refuses. The records are frozen and also shown by the common contract |
| Other models | [`af_contracts`](../../arctic-factory/contracts/README.md#models-and-engine-modules), kind `model` | The fish, nominated for TST |
| Engine modules | The same, kind `engine-module` | `arctic-engine/core`, nominated for TST |
| Arctic Factory | `af_contracts`: registry, receipts, revocation, guard | Its registry holds no revision of the Arctic Factory yet |
| 2D artwork | Its own candidates, QA and acceptance files | Not part of this |
| Shaders, games, evidence, everything else | The policy only | None. That is a gap, not an approval |

The models and pictures that games use are [listed with their hashes](../../games/arctic-leap/docs/owner-approved-models.md). The list says which bytes are in use. Nothing counts as approved, and any of them may be replaced in an ordinary pull request ([decision 0007](decisions/0007-nothing-is-approved-yet.md)).

## By kind

| Kind | Identity in DEV | What a TST nomination names | Checked before acceptance |
|---|---|---|---|
| Engine module | Folder and commit | Commit, module, consumers | Tests of all consumers; a look at each; cost on a real graphics card |
| Material, shader | Part of its module or factory revision | As its owner | Same view in each light state, WebGPU and WebGL 2 |
| Model, rig, clips | ID and revision hash | Master, GLB, levels, rig version, clips | Structure, deformation, movement and coat in play |
| Texture, surface | ID and revision hash | Files with hashes, licence | Repetition, scale, colour under neutral light |
| Landscape, scene | ID, revision, all dependencies | The whole closure | Fixed views; scale beside a bear; levels of detail |
| Generator, producer | Commit and settings | Commit, tool versions, seed | The same input gives the same bytes |
| Picture, capture | Commit, view, backend, hash of the PNG | Is evidence for something else, not nominated itself | Original size, not one flat colour, right backend |
| Whole game | Commit | Commit, engine commit, asset revisions | Rules, network, pictures, speed, play by people |

## Rules that keep it cheap

1. **Nominate only what somebody will review.** No registry entries for modules that change daily.
2. **A stage is a record that points to a commit or hash.** Never a copy, a folder name or a tag that moves.
3. **One contract.** New kinds use `af_contracts`. The bear's records stay valid and are read through an adapter. The 3D Factory has no release code; the unused code was removed in January 2027.
4. **A large file is named by its manifest.** Masters and capture sets are in the project files ([decision 0006](decisions/0006-large-files-stay-out-of-git.md)). A record names their SHA-256. A hosted check that cannot open them says "not checked here" and never "passed".
5. **A nomination fails if a dependency is missing, revoked or has another hash.** A build that uses DEV content says so on the page and in its record.
6. **Later release rules do not hold back DEV.** Missing evidence limits what may be claimed, not what may be tried.
7. **PRD sleeps** until the owner plans a release, and nothing waits for it. An agent under the same account can review DEV and TST and says that it is the same account.

## Order

AF-R03 lists what exists. With AF-R04 a second asset, the fish, and one engine module are nominated for TST, which proves the contract. No other work waits for a nomination. Other kinds follow when they have something to nominate.
