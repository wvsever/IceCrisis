# PB-11D — component compatibility gate

Reconciled main `60a1ee79e6dfa16bc9ded1426b8ba265af19f2b2`. #557 recovery tooling is merged. The [DEV/TST/PRD lifecycle](polar-bear-lifecycle.md) is now normative for stage separation. This tool compares exported review GLBs, not an authority receipt or a stage selector. No overlapping PB-11 PR was observed in the open Arctic Leap search; no exclusive lease asserted.

## Invocation

Run canonical structural QA separately for each exact candidate pair and preserve its evidence. Then:

```sh
node games/arctic-leap/factory/pb11_compatibility.cjs \
  /review/base/model.glb BASE_SHA256 \
  /review/next/model.glb NEXT_SHA256
```

Both hashes must be explicitly supplied and match the actual bytes. Use the recovered Linux DEV revision from [PB-11C](pb11-master-recovery.md) as a distinct reference, not as the exact approved Windows master. The CLI writes JSON to stdout; it does not write or promote assets.

- Exit 0: unchanged inspected interfaces (not byte identity, structural or artistic acceptance).
- Exit 1: incompatible interface or malformed/unsupported input; no composition without coordinated migration.
- Exit 2: changed geometry, UV correspondence, grooming, skin binding or animation samples/timing require explicit review and remapping evidence; no automatic pass.

Joint names, index order, parents, ancestor and local rest transforms, inverse bind values, named mesh/material attachment frames, attributes and clip channel targets are compared. Logical accessor bytes are hashed independently of buffer padding. Skin weights must be finite, nonnegative, normalized within 1e-4 and reference valid joint indices. Body material requires both float groom UV channels. All ten required animation names and finite strictly increasing time samples are required. The initial gate deliberately supports the observed single-skin, float-weight, TRS export profile only; alternative representations require a reviewed extension, not a bypass.

The comparison is conservative: changed rest/bind transforms or joint order may be intentional but must be reconciled with PB-06/07/08. Changed vertex positions, indices, normals, tangents, UVs and grooming fingerprints are not proof of correct seam correspondence. Material slot names are checked, not optical material parameters or texture appearance. Source topology, landmark matching, mesh deformation, actual paw contacts, clip endpoints, original texture provenance, collision, dependency closure and visual acceptance remain separate mandatory evidence. Run PB-11B and the existing Factory validator/source verifier for applicable structural and source checks.

## Independent observations on recovered DEV bytes

Read the actual recovered ZIP, recomputed GLB SHA-256 `1b9218ba74ebe7b21d42034cc830d91402f3899fad0bacff0e4680e8f739d301`, and inspected the binary accessors with a separate NumPy script. The three meshes have five primitive/material pairs (bear-coat, bear-fur, bear-eye, bear-claw, bear-mouth). The body has TEXCOORD_1 and TEXCOORD_2; all five primitives have JOINTS_0 and WEIGHTS_0. Largest observed weight-sum error was 1.7881393e-7; no negative or >1 weights or out-of-range joint indices observed. One skin, 37 joints, no matrix-based or unnamed nodes. Ten clips target the skin joints, with increasing nonnegative sample times and matching output counts.

These independent observations are not execution of the newly committed Node CLI. The new synthetic unit tests join the existing Factory test suite; exact-head results remain to be observed. No Blender inspection, re-export, component assembly, stage nomination or approved model change was performed. No third-party photos stored.

## Next increment

Assemble the integrated DEV master using the reconciled producer sources and scoped contributions, retaining exact input revisions and the Linux baseline. Run compatibility checks and document intentional changes/remapping before nominating TST. Do not populate PRD or replace the legacy model.
