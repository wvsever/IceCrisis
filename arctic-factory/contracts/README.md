# contracts

Version 1 of the Arctic Factory contracts, owned by AF-ARCH. [INTERFACES.md](INTERFACES.md) is the frozen agreement; this directory implements it.

| Path | Contents |
| --- | --- |
| schemas/ | JSON Schema 2020-12 for asset, scene, source-receipt, stage-receipt, registry and catalogue. The only definition of document structure. |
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
