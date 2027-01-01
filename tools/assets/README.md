# Asset catalogue

One place to ask which assets exist, who makes them, at which revision and stage, which files with which hashes, and which games use them.

```sh
node tools/assets/catalogue.mjs list [WORD]   # one line for each asset
node tools/assets/catalogue.mjs show ID       # everything about one asset
node tools/assets/catalogue.mjs check         # do the index and the inventories agree?
node tools/assets/catalogue.mjs write         # make index.json again
node --experimental-strip-types --test tools/assets/catalogue.test.mjs
```

Node 22, no packages. [`index.json`](index.json) is **made from the inventories and never edited by hand**. To change an ID, revision, hash or recorded stage, change it in its inventory and run `write`. The index approves nothing.

## Where it comes from

| Inventory | Gives |
|---|---|
| `3d-factory/manifest.json` | IDs and kinds of the 3D Factory |
| [Runtime asset register](../../games/arctic-leap/docs/owner-approved-models.md) | Prototype models and pictures, revisions, hashes; historical approval is not current permission |
| Stage records of the bear, below `games/arctic-leap/development/`, `test/` and `production/` | Development revisions and which one is chosen |
| `arctic-factory/contracts/catalogue.json` | IDs and status of the Arctic Factory |
| `arctic-factory/contracts/registry.json` | Revisions and stages of models and engine modules, with their `descriptor.json` |
| [Credits of Last Ice](../../games/last-ice/public/CREDITS.md) | CC0 photographs, skies and props, with their origin. They have IDs such as `last-ice/props/rack`. And the ice that the Arctic Factory's tools made for this game alone, `last-ice/ice/…`, with its hash |
| `manifest.json` in the root | Nothing but a pointer: the 2D artwork is one entry and keeps its own rules |
| `models.ts` of each game | Which game uses what |

An inventory that moves or takes another form is an error, not a gap. The paths are at the top of [`sources.mjs`](sources.mjs) and in the workflow `asset-catalogue.yml`.

## Models in a game

A game names each model with its exact revision in its `models.ts`, and gives that to `sharedModels` of [`vite.ts`](vite.ts). The build and the development server read the file through the index and stop with a message if the revision is unknown or a byte differs. To use another revision, change the line in `models.ts` and run `write`. The registered prototype files lie in Arctic Leap's `public/` folder, where the records name them. Its loader also reads the simpler triangle lists, which it gets with `levels: true`.

`check` also stops when a game uses a revision that is revoked, or that needs one which is missing or revoked.

## What a field means

| Field | Meaning |
|---|---|
| `state` | `planned`: a name only. `producer`: code can make it, no revision is kept in Git. `available`: at least one revision with files. `elsewhere`: kept under its own rules, see `source` |
| `stage` | Everything is DEV unless a record says otherwise. `ownerApproved` is a historical inventory field, not current approval or PRD; see [decision 0007](../../docs/architecture/decisions/0007-nothing-is-approved-yet.md) |
| `stages` | The revision that each stage points to, for assets that have stage records |
| `revision` | As its maker wrote it. `null` when the inventory gives none; the hash of the file is then its identity |
| `levels` | How the levels of detail are stored, see below. `null` when there are none |
| `needs` | Other revisions that this one is made for or from. Left out where the inventory does not say |
| `consumers` | Games, with `ordinary` or `development` build. Tests, review tools and content that somebody chooses at build time are not listed |

The index compares the bytes in the working tree with the hashes. Whether a stage record is valid at its own commit is checked by `polar_bear_stages.cjs`, and for everything in the registry by `python -m af_contracts verify-registry`.

## Formats of the levels of detail

- **`index-lists`**: a `.levels` file beside the GLB. It holds simpler triangle lists over the unchanged vertices of that GLB, so it fits only the exact model it was made from. Layout, little-endian: the length of the header in bytes (unsigned 32-bit, a multiple of four); the header, JSON padded with spaces; then all indices as unsigned 32-bit numbers. The header is a list with one item for each distinct indexed surface, in scene order: `{ vertices, levels, fur }`. Items of `levels` and `fur` are `{ start, count, error }`, counted in indices. Made by the 3D Factory's `derive_lods.cjs` and Arctic Leap's `npm run models`; read by `games/arctic-leap/game/src/assets/levels.ts`.
- **`separate-files`**: `-lod0.glb` to `-lod2.glb`, each complete, with measured errors in the descriptor. Used by the Arctic Factory. No revision in the index has it yet.

## Landscape of a development build
An ordinary build has scenery made in code by each game. A development build adds the landscape of the Arctic Factory: a glacier bay in Last Bear Standing (`AF-LANDSCAPE-004`), a rocky shore with a station under mountains in Arctic Rescue (`AF-LANDSCAPE-005`). It is under review and not for release, and the menu says so. [`tools/assets/development-content.ts`](development-content.ts) takes the folder named in `DEVELOPMENT_CONTENT`, checks every hash, and writes `dist-development/`; [how to make that folder](../../arctic-factory/runtime/README.md#a-landscape-in-a-game). The server and the rules never load it.
