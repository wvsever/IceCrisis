# PB-01 — Exact registered bear: anatomical baseline and adult-scale qualification

Inspection commit: `0c12c07934d11c4a86348bf8bd0be69bc5f11aa9`. Branch base: `db108c3a0be466ad20b4a8c12744cb289f6a840a`; the same GLB blob and owner-register digest were reconfirmed at this revision. Companion to [PB-01 anatomical standard](pb-01-anatomical-standard.md), [landmark handoff](pb-01-landmark-handoff.md), [PB-11 integration](pb11-integration.md) and [PB-12 verification](pb-12-photorealism-verification.md). This is a read-only anatomical baseline, not a new model, visual verdict, production acceptance or runtime scale change.

## 1. Exact identity and what was actually inspected

| Field | Observation |
| --- | --- |
| Registered runtime path | `games/arctic-leap/game/public/models/polar-bear-cub.glb` |
| Git blob | `0cc7e963e7c670d392e41229bcacd0c257c468cc` |
| Actual decoded byte count | 6,094,416; equals GLB header length |
| Actual recomputed SHA-256 | `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a` |
| Owner register | Same SHA-256; declared Factory revision `9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad` |
| Format | glTF 2.0 binary, JSON/BIN chunks |
| Mesh nodes | Bear body, Bear fur cards, Bear eyes and claws; all three scene-root mesh transforms identity |
| Skin | 37 joints; decoded inverse bind matrices and composed scene-graph transforms |

Read the exact repository file via GitHub contents API in base64 mode, decoded complete bytes, computed SHA-256 over the decoded GLB (hash implementation also checked against the standard SHA-256 test vector for ASCII `abc`). Parsed the JSON and BIN chunks and read all POSITION float components directly; reported accessor bounds were independently reproduced, not merely copied from JSON. Composed glTF node TRS transforms and inverse bind matrices. Maximum absolute component residual of joint world matrix times corresponding inverse bind matrix relative to identity was approximately 3.62e-7 across 37 joints. Mesh roots are identity. This establishes that the default rest transform is consistent with the stored bind geometry at float precision; it is not an evaluation of animated skin weights or authored neutral stance. The actual editable Blender source, export repeatability, runtime loading, LODs, animation playback and artistic quality were not examined. This report does not replace PB-11's full baseline verifier or PB-12 review.

The owner register authorizes these exact existing bytes. It does not establish that the registered bear already meets the adult artistic target. This is the registered runtime baseline, **not** a newly assembled adult DEV bear and not a TST nomination. Do not equate the current procedural source, an earlier registered GLB, or a proposed component PR with these bytes. PRs #529, #532, #545, #546 and #549 were open when first inspected; their proposed work is contextual and not presumed merged.

## 2. Direct geometric observations (G frame, stored bind geometry)

All values below are metres in exported GLB coordinates, rounded to millimetres for readability. X lateral, Y up, Z forward; orientation is consistent with bilateral joint names and head/tail positions below. `POSITION` accessor records may include duplicated vertices at UV/normal splits, not unique anatomical surface points.

| Object / material | POSITION records | Min X/Y/Z | Max X/Y/Z | Extent X/Y/Z |
| --- | ---: | --- | --- | --- |
| Bear body / bear-coat | 22,357 | -0.210 / 0.001 / -0.503 | 0.210 / 0.783 / 0.594 | 0.420 / 0.782 / 1.097 |
| Bear fur cards / bear-fur | 20,700 | -0.223 / 0.067 / -0.523 | 0.223 / 0.757 / 0.291 | 0.446 / 0.690 / 0.814 |
| Bear eyes and claws / bear-eye | 848 | -0.063 / 0.694 / 0.443 | 0.063 / 0.722 / 0.468 | 0.127 / 0.028 / 0.025 |
| Bear eyes and claws / bear-claw | 840 | -0.198 / 0.022 / -0.283 | 0.198 / 0.042 / 0.184 | 0.395 / 0.020 / 0.467 |
| Bear eyes and claws / bear-mouth | 3,291 | -0.066 / 0.615 / 0.444 | 0.066 / 0.723 / 0.592 | 0.131 / 0.109 / 0.147 |

The body plus non-fur detail union has the same bounds as Bear body alone. Static fur-card inclusion changes the union X/Z extent to about 0.446/1.117 m, with unchanged Y extent. This is not a rendered groom envelope: shader-generated shells, deformation, lighting and LODs can change what appears. Bounds alone do not describe the body shape.

### Critical scale distinction

The registered body envelope at stored export scale is approximately **1.097 m longitudinally and 0.782 m vertically**. Neither is the PB-01 L (nose-to-tail-root projection) nor H (ground-to-withers), and the top of the head must not be used as withers. No neutral pose, surface landmark or runtime world-scale measurement is available. The PB-01 adult exploration bands (L 1.8–2.1 m and H 1.0–1.3 m) cannot be attained inside the unmodified fur-off bind envelope at its stored scale. This is an observed geometric scale discrepancy with the absolute artistic target, not a finding that the actual gameplay bear is too small or visually juvenile. A deliberate game-unit presentation transform may be appropriate; its existence and magnitude are unverified here.

The ratio of full body Y/Z extents is not H/L. Do not compare it with the anatomical ratio band. Uniform scaling cannot correct any dimensionless proportional defect. Conversely a beautiful adult-shaped model stored at gameplay scale should not be rejected solely for its export metres without a documented anatomical-to-runtime scale mapping. The existing bands remain provisional artistic targets, not a new asset or gameplay requirement.

**Decision required from PB-02/06/11 and owner as appropriate:** document which frame represents biological reference metres and which represents established game dimensions, and verify any mapping from the actual runtime implementation. Choose deliberately between life-scale DEV authoring with explicit approved export/presentation mapping, or an intentionally normalized DEV model with a recorded equivalent reference scale. Do not choose an arbitrary multiplier to force agreement, silently modify existing model bounds/rig/collision, or assume a production/runtime replacement is authorized. PB-01 proposes no change to physical or simulation scale. Use dimensionless anatomical measurements and visually matched poses independently of this decision.

## 3. Measured joint proxies, not anatomical surface landmarks

The following actual G-frame rest joint origins were obtained from the decoded node hierarchy, not from juvenile producer constants. Prefix LM semantics per the [handoff](pb-01-landmark-handoff.md). Mapping confidence remains PROXY_ONLY for anatomical interpretation. A joint position is a directly measured rig value; it is not proof of correct joint placement in the visible bear.

| Existing node / semantic proxy | Left X/Y/Z | Right X/Y/Z |
| --- | --- | --- |
| head / LM-N06 occiput proxy (midline) | 0.000 / 0.659 / 0.300 | — |
| tail (midline joint; not surface LM-T10) | 0.000 / 0.545 / -0.455 | — |
| upperarm / LM-T02 shoulder | 0.103 / 0.455 / 0.075 | -0.103 / 0.455 / 0.075 |
| forearm / LM-F01 elbow | 0.128 / 0.295 / 0.005 | -0.128 / 0.295 / 0.005 |
| paw / LM-F02 carpus | 0.118 / 0.088 / 0.050 | -0.118 / 0.088 / 0.050 |
| thigh / LM-T08 hip | 0.098 / 0.450 / -0.355 | -0.098 / 0.450 / -0.355 |
| shin / LM-H01 stifle | 0.128 / 0.282 / -0.255 | -0.128 / 0.282 / -0.255 |
| foot / LM-H02 hock | 0.118 / 0.092 / -0.405 | -0.118 / 0.092 / -0.405 |

Left aggregate `fingers.L` origin = (0.102, 0.026, 0.126); `toes.L` origin = (0.138, 0.026, -0.287). These are skeletal ball proxies, not toe tips, sole centroids or five separately articulated digits.

| Rest 3D joint-origin segment | Left m | Right m |
| --- | ---: | ---: |
| Shoulder–elbow | 0.1764 | 0.1764 |
| Elbow–carpus | 0.2121 | 0.2121 |
| Carpus–aggregate fore ball | 0.0996 | 0.0996 |
| Hip–stifle | 0.1978 | 0.1978 |
| Stifle–hock | 0.2423 | 0.2423 |
| Hock–aggregate hind ball | 0.1370 | 0.1370 |

The rest skeleton is approximately bilaterally symmetric for these sampled segments. This is a reference for detecting unintended changes in future component integration, not evidence that these lengths are biologically correct. In particular neither the source skeleton nor these results resolve natural toe splay, surface muscle volume, actual ground contacts or stance loading. No biological segment-ratio acceptance bands are available; do not make these legacy ratios mandatory for the adult model.

## 4. Reproduction and comparability

Use the exact commit/path and register; verify the decoded file independently before reading. Use an existing PB-11 baseline tool when qualified for identity and structural verification; the following is a description of the additional anatomical inspection, not a competing validator or executable contract.

1. Parse binary header (magic, version, byte count) and JSON and BIN chunk headers. For each mesh primitive read its POSITION accessor as FLOAT VEC3, using buffer-view byteOffset plus accessor byteOffset and byteStride (or packed 12 bytes). Confirm accessor count, type, supported storage and actual min/max by reading all vertices. If compression, sparse accessors, different node transforms or morph targets are present, adapt the procedure or mark unsupported rather than reusing these assumptions.
2. Compose local glTF node matrices in parent-to-child order using column-major matrices, TRS = translation × quaternion rotation × scale, or actual explicit matrix. Verify named mesh nodes and root transforms. Obtain skeletal points from transformed node origins, not local translation in the parent's bone frame. Check each inverse bind matrix against its matching joint index and mesh transform; for these identity mesh nodes jointWorld × inverseBind is approximately identity at rest.
3. For an original full anatomical measurement, use the actual evaluated neutral stance and annotate LM surface/contact landmarks on the original fur-off geometry according to the handoff. Use ground, withers and actual nose/tail-root endpoints, not extrema or head/tail joint proxies. Report method, values, evidence, uncertainty and exact revision. Record actual loaded runtime scale separately using a reproducible browser witness when relevant.
4. For repeat measurements verify the new SHA-256 and exact component/rig/groom dependency closure. Keep this baseline immutable as the earlier registered reference; append a new dated revision record rather than replacing these measurements with those of a new bear. Do not interpret a changed digest, source parameter or generated preview as proof of geometric improvement.

The initial inspection used in-memory numeric analysis of the original project GLB, with no external photographic media retrieved, stored or used. The recorded precision is computational output rounded for review, not biological measurement accuracy.

## 5. Adult development qualification priorities

PB-02's source-only torso increment #545 deliberately retains overall scale and head/limb/rig anchors. Its bounded regional offsets are an anatomically reasonable sculpting hypothesis, but it does not resolve the absolute scale decision or establish an adult L/H. PB-06 #549 is a proposed localized shoulder-weight correction and cannot on its own establish correct adult shoulder anatomy. PB-11 owns assembly and exact master provenance; PB-12 owns independent review. This is advisory routing, not component approval or an exclusive claim.

| Evidence | Status in this PB-01 inspection | Next owner / dependency |
| --- | --- | --- |
| Actual registered GLB digest and stored body bounds | MEASURED | PB-11: retain as baseline identity |
| Actual rest joint transforms and sampled segment lengths | MEASURED rig quantities; PROXY_ONLY anatomy | PB-06/11: compare exact integrated revision |
| Biological-reference-to-game scale mapping | NOT_MEASURED / decision outstanding | PB-02/06/11 and relevant runtime owner |
| L, H, K and all surface-derived adult proportions | NOT_MEASURED | PB-02/03/05/11: surface landmark annotation in evaluated neutral pose |
| Paws, actual load contact, gait and motion | NOT_MEASURED | PB-05/06/07/12: exact pose/contact evidence |
| Fur-off/on silhouette, facial, regional coat and attachment quality | NOT ASSESSED | PB-03/04/08/09/10/12: original matched renders |
| Comparison against F01/F02 and supplementary species views | NOT ASSESSED | PB-12: browser-only comparative art review |
| Integrated adult DEV master, TST nomination or independent acceptance | NOT ASSESSED | PB-11/12; authorized lifecycle and actual immutable evidence |

No photograph identity or capture-date confidence is changed. No reference photo was downloaded, copied, embedded or committed. No model, source mesh, rig, shader, animation, workflow, runtime or approval register changed. This partial, numerical baseline materially narrows the next anatomical review without claiming that the current bear is either accepted or rejected.
