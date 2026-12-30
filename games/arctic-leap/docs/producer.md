# Asset producer

`factory/produce.py` builds all 16 required assets and three optional floes from source code and puts each one through the canonical validator. The rest of the factory checks, publishes and accepts candidates; this is the part that makes them.

```sh
npm --prefix games/arctic-leap/factory install --ignore-scripts --no-audit --no-fund --package-lock=false
python3 games/arctic-leap/factory/produce.py --blender /verified/blender --out /output/produced --jobs 3
```

Add `--asset ID` (repeatable) to build a subset. Blender 4.5.14 is required for the models. Everything is seeded.

## What comes out
`<out>/candidates/<category>/<id>/<revision>/` holds complete candidate folders in the canonical layout. `production.json` lists every revision, its metrics, totals against the provisional payload budget, and a `selection` map that the scene and preview tools accept. A failed asset is reported and produces no folder.

An asset is written only after:
1. a fresh Blender process re-exports the saved `.blend` to exactly the same GLB bytes (models);
2. `validate.cjs` accepts the finished folder, with zero Khronos errors and warnings.

## What it does not do
It never writes into the repository, publishes, takes a lease, accepts or promotes. The production stop in [AGENTS.md](../AGENTS.md) still applies. The output is original procedural artwork offered as a draft for independent artistic review; passing the validator is not that review.

## Review the drafts
```sh
python3 games/arctic-leap/factory/produce_review.py --produced /output/produced --blender /verified/blender \
  --head "$(git rev-parse HEAD)" --out /output/review --source --scene
```
This runs the drafts through the existing publication core in a temporary local Git repository, the sandboxed source verifier (`--source`, needs bubblewrap and passwordless sudo) and the integrated scene render (`--scene`). The **Arctic Leap producer QA** workflow generates all assets once, then runs sandboxed source review and integrated scene review on separate runners consuming the same exact-head production artifact. Both independently revalidate the candidate bytes. The original `produce` check fails unless both jobs pass and their full inventory, head and production report SHA-256 agree. The combined artifact retains `produced/` and `review/`, with separate review receipts. This reduces the critical path at the cost of another Blender setup and additional runner capacity; compare actual Actions durations and runner consumption before claiming a speedup.

## Where to change things
| File in `factory/producer/` | Contents |
|---|---|
| `bear.py`, `bear_coat.py`, `bear_face.py` | Anatomy and assembly; colours, hair data and locks; eyes, nose, mouth, pads and claws |
| `bear_rig.py`, `bear_motion.py` | Joints and landmarks; ten clips |
| `fish.py` | Body, fins, skin maps, swim and leap |
| `ice.py` | Five floes and the iceberg |
| `flat.py` | Five materials, three effect atlases, HUD (`HUD_REGIONS` gives the sprite rectangles) |
| `audio.py` | Ambience and five gameplay sounds |
| `core.py`, `rig.py` | Noise, distance fields, meshing, baking, encoders; limb solving and skinning |
| `blender_io.py` | Editable scene assembly and the export profile |

Conventions the engine needs:
- Clips play in place at 24 fps. `idle`, `walk`, `run`, `airborne`, `swim` (bear) and `swim` (fish) loop, with the last frame equal to the first. `crouch` → `launch` → `airborne` → `catch` → `airborne` → `land` → `idle` and `swim` → `climb` → `idle` meet exactly in pose, though not in speed; a short blend helps from `swim` to `climb`.
- Stance paws move back at a constant 0.39 m/s in `walk` and 1.85 m/s in `run`; move the bear at that speed to avoid sliding.
- No clip declares ground contacts, so visual QA reports foot contact as not measured. Blender's `NLA_TRACKS` export drops animation extras, and markers added to the GLB afterwards would break exact re-export.
- Each point of the bear's skin carries its hair for the game's fur shader: `TEXCOORD_1` and the first half of `TEXCOORD_2` hold the vector from hair root to tip in metres, in model space at rest; the second half is how far hairs gather into locks (0 even, 1 separate).
- `belly`, `ham.*`, `lid.*`, `lidlow.*` and `tongue` are extra joints of the bear for soft tissue and face.
- `FLOES` in `ice.py` describes each floe in numbers. A and B are the first two and must keep their exact bytes. C is a long slab with cracks across it, and one part lies 5 cm lower. D is small and thick, with a raised rim and broken blocks frozen to one side of it. E is wide, with straight sides and cracks that meet three by three. C, D and E use fewer triangles and stronger JPEG compression, for a smaller download.
- Floes use the waterline as height zero. Their collision box is inset to 88% of the width so the bear cannot stand on the overhanging lip. The box of floe D ends at the snow, not at the blocks on its rim.
- The bear's fur is single-sided and its jaw opens in `catch`. The fish has a `tail.tip` bone and swims two beats per loop.
- The iceberg ends flat at height zero; sink it slightly where waves could expose the base.
- The splash waterline is at 82% of the cell height, with rings below it. Its last frame is almost empty.
- The snow-particle atlas is sixteen variants (four crystals, twelve clumps), not a sequence.
- Water waves travel along V. Fur runtime maps are 512 px, the other materials 1024 px.
- Audio is 44.1 kHz; the ambience is a seamless 14 s loop.

## Export rules
Opaque model textures are JPEG without chroma subsampling, encoded in `blender_io.py` and packed, so the exporter copies the bytes unchanged. Textures with alpha stay PNG. Occlusion/roughness/metalness maps of 1024 px or more are halved.

Tangents are exported when a material has a normal map. `source_verify_worker.py` applies the same rule, so other masters export as before. Both run Blender on one thread: Blender accumulates tangents across threads, and more than one changes their last bits between runs.

GLB, PNG and WAV bytes repeat on the same machine and tool versions. `.blend` files do not (they contain memory addresses), so a rebuild gives a model a new revision even when its GLB is identical. Keep the folder you intend to submit.

## Known limits
- The hair data and loose locks need the game shader to look like fur; without it the bear is drawn as bare painted skin with locks. Wetness is a state of the game, not a model.
- No LODs yet.
- Audio was checked numerically, not by a listener.
- Engine rendering, performance and collision are untested.
