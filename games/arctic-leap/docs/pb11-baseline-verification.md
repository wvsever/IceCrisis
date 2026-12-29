# PB-11B — exact-revision baseline verification

Reconciled main at `1b8f8669472e66f41083f61b3efdb5d02eb27015`: PB-11 interface contract is present; the owner register now identifies runtime SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`, Factory revision `9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad` and producer commit `820725ea`. These are registered values, not hashes recomputed during authoring. Reconcile again at execution. Open #526 modifies facial producer code, not the new read-only tool. No exclusive claim or publication authority asserted.

## Run

From a clean checkout of the exact review commit containing this tool:

```sh
npm --prefix games/arctic-leap/factory install --ignore-scripts --no-audit --no-fund --package-lock=false
npm --prefix games/arctic-leap/factory test
node games/arctic-leap/factory/pb11_baseline.cjs "$(git rev-parse HEAD)" > /tmp/pb11-baseline.json
```

The optional second positional argument is the absolute directory of the exact registered Factory candidate, if recovered with its original descriptor and bytes. The existing candidate validator verifies its revision, source/runtime digests, header and structural constraints. The tool rejects a different regenerated revision or runtime hash, and refuses nonempty dependencies rather than pretending to resolve them. It reports source-header verification separately from editable-source inspection. Missing source is explicitly reported, not a successful source gate.

The tool reads the register and runtime from pinned Git objects (not working-tree binary files), requires a clean tracked Factory tree, independently hashes the runtime, invokes existing model structural checks and inventories actual node transforms, skin joints, mesh primitive attributes, material names, embedded texture SHA-256 values and clip channel targets. Without the descriptor it checks ground-centered origin but not collision metadata. It writes JSON to stdout only; errors exit nonzero. No new required workflow, no Blender invocation or binary writes.

## Remaining integration gates

Locate the exact original editable master from the approved producer run or trusted storage; if unavailable, recover a new master using the existing producer at the recorded commit and distinguish it from the original. Preserve immutable output and compare GLB bytes to the owner register. A different .blend digest creates a different Factory revision even when GLB bytes match. Run isolated source verification and fresh single-thread Blender re-export; check source topology, landmark correspondence, groom ABI and complete animation/dependency compatibility before composing components. Use the authorized development lane for review-only assets, never the canonical candidate or shipped paths.

The report is observational and is not an approval receipt. Synthetic unit fixtures exercise the approval parser, byte mismatch, inventory and embedded-image rejection; they cannot establish real-model or visual acceptance. Exact-head tests and actual model report must be observed before claiming verification.
