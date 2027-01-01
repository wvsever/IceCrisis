# contracts

Version 1 of the contracts of the Arctic Factory, owned by AF-ARCH. Models of the 3D Factory and modules of the Arctic Engine use them too: one contract for all stages. [INTERFACES.md](INTERFACES.md) is the frozen agreement; this directory implements it.

| Path | Contents |
| --- | --- |
| schemas/ | JSON Schema 2020-12 for asset, scene, model, engine-module, qualification, source-receipt, stage-receipt, registry and catalogue. The only definition of document structure. |
| af_contracts/ | Validator, hashing, closure, stage guard, builder and CLI. Python 3.11+, standard library only. Reads schemas/ at run time and adds the rules a schema cannot express. |
| registry.json | Stage registry. Empty: no revision is registered. |
| catalogue.json | IDs from [docs/catalogue.md](../docs/catalogue.md). Status `planned`: a name only. `producer`: code in this repository makes it. Neither means that a revision is registered or accepted. |
| vectors/canonical.json | Canonical JSON and revision vectors for any implementation. |
| tests/ | Unit tests and synthetic fixtures. |

## Commands

Run from this directory. Exit status is 0 for success, 1 for a contract violation with the reason on stderr, 2 for wrong usage.

```
python -m unittest discover -t . -s tests
python -m af_contracts validate [--with-files] [--stage-receipt FILE] FILE...
python -m af_contracts hash FILE
python -m af_contracts resolve ASSET_ID REVISION --stage DEV --build isolated --store DIR [--registry FILE]
python -m af_contracts resolve ID REVISION --stage DEV --build isolated [--project-files DIR]
python -m af_contracts verify-registry [--project-files DIR]
python -m af_contracts verify-package DIR [--store DIR]
python -m af_contracts verify-development DIR [--registry FILE]
```

Two tests skip with a message when `jsonschema` or `node` is missing.

## Building a descriptor

```python
from pathlib import Path
from af_contracts import build, canonical

receipt = canonical.read_json(Path("../sources/receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json"))
descriptor = build.build_asset_descriptor(
    out, asset_id="AF-TERRAIN-001", category="AF-01", title="...",
    producer_commit=commit, command="...", seed=7, configuration={...}, toolchain={"python": "3.11"},
    sources=[build.source_reference(receipt)], licence={"name": "...", "attribution": "..."},
    file_roles={"terrain.glb": "runtime-glb"}, bounds={...}, geometry={...},
    dependencies=[build.dependency_reference(material, "material")],
)
build.store_revision(out, store, descriptor)
registry["entries"].append(build.registry_entry(descriptor))
```

- `file_roles` must name every file in `out`. Unlisted files are an error.
- Everything in a descriptor changes the revision. Keep build time and peak memory in an evidence report outside `out`, or identical output gets a new revision on every run.
- The store layout is `<store>/<assetId>/<revision>/descriptor.json` plus the inventoried files. Scenes use `build_scene_descriptor` and `store_revision(None, ...)`.
- Stored descriptors always say `DEV`. A TST nomination is a receipt from `build_test_receipt`, added to `registry.stageReceipts`.

## Models and engine modules

A model (kind `model`, ID such as `arctic-fish`) and an engine module (kind `engine-module`, ID such as `arctic-engine/core`) are not copied to a store. Their files stay in Git, and the descriptor names each with path, commit, size and SHA-256.

| Kind | Descriptor | Files it may name |
| --- | --- | --- |
| `model` | `3d-factory/development/assets/<id>/<revision>/descriptor.json` | Below that model's folder there or in `games/arctic-leap/development/assets/<id>/`, its shipped `.glb` and `.levels`, and its exact Python exporter in `3d-factory/producer/` for procedural models |
| `engine-module` | `arctic-engine/development/<module>/<revision>/descriptor.json` | All files of the module at one commit, and tests of the engine |

- **Only something that somebody will review needs a descriptor.** Everything without one is DEV.
- The revision is the whole SHA-256 of the canonical descriptor, 64 characters, as the 3D Factory has always written it.
- Commit the files first, then the descriptor that names their commit. Merge with a merge commit: squashing would lose it.
- A code-generated model may use its editable Python source instead of a `.blend` master: include the exact exporter as a `producer` file reference with its commit, size and SHA-256, under `3d-factory/producer/`. An unpinned exporter name alone is not sufficient. Other models still require their editable master.
- A master outside Git is an item of `outside`. The `manifest.json` that says where it is must be one of `files`. `--project-files /mnt/project-files/` compares the bytes; without it the master is listed under `notCheckedHere`, never as passed.
- The bear's frozen records (`games/arctic-leap/development/assets/polar-bear-cub/integration/<revision>/stage.json`) are shown as models. They keep their place, bytes and revision; the record is the identity, not the view of it. `3d-factory/polar_bear_stages.cjs` still serves Arctic Leap's build tools. New bear revisions go to the new place.

```python
from af_contracts import build
from af_contracts.repository import Repository, finish, revision_folder

repository = Repository(root)
files = [repository.file_reference(commit, path, "module") for path in repository.listing(commit, "arctic-engine/core")]
descriptor = finish({"kind": "engine-module", "assetId": "arctic-engine/core", "title": "...", "consumers": ["games/common"],
                     "dependencies": [], "files": files, "limitations": []})
folder = revision_folder(descriptor["assetId"], descriptor["revision"])  # write descriptor.json here
registry["entries"].append(build.registry_entry(descriptor))
```

To nominate it for TST, put `qualification.json` in the same folder: what was checked and how, and a review by somebody else, with `sameAccount` true if that is another agent of the same owner. Then add a receipt from `build_test_receipt` that names this file and its SHA-256. A check that failed, or a reviewer who says no, stops it; what was not checked is only shown.

## What the guard does

- `resolve` needs an exact ID, revision, stage and build kind. A build's `--registry` is added to the committed registry.json, whose revocations always apply. To revoke an unregistered build revision, commit its entry together with the revocation. `resolve` verifies the registry, revocations, source receipts, catalogue, every descriptor, every file's size and SHA-256, and the whole closure. It refuses symbolic links, undeclared files, cycles and two revisions of one asset.
- TST needs one unrevoked receipt whose closure equals the verified one. A dependency listed as TST needs its own receipt, checked the same way at every depth.
- A release build accepts PRD only, and PRD always fails because no authority exists. No release can currently include Arctic Factory content.
- `verify-package` fails on Factory IDs, revisions, mask attributes and documents in any file, also in UTF-16 and UTF-32 text, and on archives it cannot look into.
- `verify-development` accepts a game build with Factory content only if it is marked as a development build, holds exactly the listed files with their hashes, names DEV revisions whose descriptors verify, and none is revoked.

## Limits

- `verify-package` finds a renamed binary without identifying text, such as a texture, only with `--store` and only if its bytes are unchanged.
- It cannot detect a texture or model that was re-encoded, resized, cropped or edited, or one appended to another file. It does not decode base64, encryption, `\x41`-style escapes outside JSON, or IDs assembled from pieces at run time.
- A technical qualification is a reference and hash. Its existence and content are not checked.
- Receipts are not signed. Content-derived IDs detect edits, not a forged receipt; the registry relies on repository review.
- Rules stricter than INTERFACES.md: paths may not contain `:`, `%`, `?`, `#`, invisible characters, reserved device names or segments ending in a dot or edge whitespace. Integral numbers beyond ±(2^53−1) are rejected in any spelling, including `1e21`.

Follow [Factory instructions](../AGENTS.md) and [roadmap](../docs/roadmap.md).
