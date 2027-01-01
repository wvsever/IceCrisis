# Models and pictures in the game

**Since 31 December 2026 this page is a register, not a permission.** The owner said that nothing is approved and nothing is released. An agent may replace any file below in an ordinary pull request, with the new hash here ([decision 0007](../../../docs/architecture/decisions/0007-nothing-is-approved-yet.md)). The rest of this page tells how the files got here; where it asks for approval, the decision goes before it. The file keeps its name because tools read it.

On 28 December 2026 the owner of the repository decided that five models may ship with the game, as an exception to the production stop (#60, #70). On 30 December 2026 the owner allowed new ice floe models as well ([below](#three-more-ice-floes)). All eight are in [`game/public/models/`](../game/public/models), and the legacy prototype build includes them. Explicit non-release staged builds replace only the bear with a selected DEV/TST runtime pair; this does not approve the replacement or extend the owner exception.

| File | SHA-256 | Factory revision |
|---|---|---|
| `polar-bear-cub.glb` | `742c254bd1bfdb8fb9ce1d015fff60b639aed3cff960023cd464738bc242ccac` | `a37faa2157e864e803c5b20ed649608fce01a02c0e9d9117cca39d4fda204bfc` |
| `arctic-fish.glb` | `41d83920da183074a540d5ffd44fce6d8c1afbad4029aba946800c132aced729` | `208b831f29a9a6dda25c60aeef893e3c56e948f1316f0049f5778cdfe6cc5933` |
| `ice-floe-a.glb` | `6e73074c028490c200841179f54dfd64c49f31850cbf52c806691febb9e78c88` | `ab9e8c91a68592b982c0448d77ecf77c4f2514e98658190a44c2c5159ee8fcae` |
| `ice-floe-b.glb` | `1795639896604d3492af6f40d23e66dfa29231bf6e250e5176317d7e294d13d6` | `76e1fd83689ab20bb7f1aa5ab2b4463ea7c04caa381ac2d558383f8870d30073` |
| `ice-floe-c.glb` | `5d51333f0cf013970afe150516eccc4344155478ba4fb98b62dee421068d83ad` | `3fcea8f1b7bb2255bc6d817d5559abca3ead917f2b1a98627804fa8e26ed254c` |
| `ice-floe-d.glb` | `00ef84b062c1957a72c99b5e01bab1104f16781b94408d8e085b8a6dd27fecbf` | `fb608f3d469a8ba8ee5dd227bc6c9c7fb7742bb67b68225f2785f179666bf27d` |
| `ice-floe-e.glb` | `5438b527a34b40d15552fc88901b746e5d8a27c87354d611c87644e169f2b7ad` | `43d0f70d707f8fa3c151c15c05336199328bbffd27a2d28ccd2ac7870c28c08d` |
| `iceberg.glb` | `1762917cac509e6176b67d5bc54b76fc8959c471c034cdbfdf903b7118d278e0` | `d0e7795a8cfa4c0f5165d33e3e716af755bc50f407afcc03a68361ce24dc8fb5` |

## Three more ice floes
The ten floes of a course shared two models, so the ice looked repetitive (#325). On 30 December 2026 the owner was asked "for #325, do you want to allow new ice floe models that change the courses?" and answered "Yes, you can create different types of floes".

That is permission to make new floe models and to change courses with them. It is not approval of exact files. The owner approves the three files `ice-floe-c.glb`, `ice-floe-d.glb` and `ice-floe-e.glb`, with the hashes above, by merging the pull request that adds them; until then they are a proposal. The five earlier files are unchanged.

## Pictures of the distant land
On 30 December 2026 the owner played a test build with a prerendered fjord as the distant land (#764). Asked "Put the new fjord backdrop in the real Arctic Leap?", the owner chose "Yes, in all lights": daylight, overcast, golden hour and night, with these pictures allowed in the release guard. On 1 January 2027 all five were rendered again from the newer terrain, rock and snow, under [decision 0007](../../../docs/architecture/decisions/0007-nothing-is-approved-yet.md); the owner has not judged these exact files. They are in [`game/public/backdrops/`](../game/public/backdrops).

| File | SHA-256 |
|---|---|
| `fjord-daylight.webp` | `153fd316190adf02b5950ee65a9609b2e5d3b72c8abb6662a5da4cbf816a00be` |
| `fjord-overcast.webp` | `a596c96136b592d1bc448e32342dcc0388be38feeed65cb57ca8386cb175d474` |
| `fjord-golden-hour.webp` | `5c721bec7eb09de74e11f6fe06995967f5278d709a4db1a8781fa3f0ad0520b6` |
| `fjord-aurora.webp` | `78ec889236c4838615e879e377714534cdf9bb95459c5f99ed441783de4d82f2` |
| `fjord-land.png` | `36570ca4b76dee4c2a39795ac590b3c94a4cd35d80252c224d492e5220d899e8` |

They are original procedural work from this repository: renders of the landscape of the [Arctic Factory](../../../arctic-factory/README.md), without outside images, models or measurements. How to make them again is described with [its panorama tool](../../../arctic-factory/runtime/README.md). Under decision 0007 a changed development picture needs its new hash here and in the [release guard](../../../arctic-factory/tests/release_guard.py). Nothing else of the Arctic Factory may be in a release of a game. For development builds the owner widened this on 31 December 2026, see the [root policy](../../../AGENTS.md#development-phase-and-photographic-target).

## What the exception covers
- Exactly these files, and the `.levels` files that `npm run models` calculates from them. Under decision 0007 a changed development model needs its new hash in this table, not a separate owner approval. The bear was replaced seven times by versions that the owner approved, and on 1 January 2027 an eighth time under decision 0007; the owner has not judged that file.
- The five pictures of the distant land, exactly as listed.
- Use in the game only. Everything else in the inventory stays under the production stop, including the sounds. The rules for `candidates/` and `assets/`, and their validation, are unchanged.

## Development revisions

Agents may develop and merge review-only source and model components under the [development asset lane](../AGENTS.md#development-asset-lane-owner-directed). Decision 0007 separately permits ordinary development PRs to replace registered runtime files and derived levels, with updated hashes and applicable checks. This is not permission for public release. The registered bear is the reference DEV baseline for the [DEV/TST/PRD lifecycle](polar-bear-lifecycle.md), not a qualified PRD asset. Isolated DEV/TST builds use separate revisions through the implemented stage selector and packaging guards; they do not confer release authority.

## What it is not
The models passed the structural validator, but no independent reviewer has accepted them, and they have no acceptance receipt. The exception does not complete or replace #60 or #70.

## Origin
Original procedural work by the [producer](producer.md) in this repository, without outside images, models or textures. Built with Blender 4.5.14: the bear from commit `ee46e039`, the fish, floes A and B and the iceberg from commit `1106c665`, and floes C, D and E from the commit "Produce three more ice floe models (#325)".
