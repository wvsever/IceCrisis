# sources

Provenance receipts and rights reviews only: no bulk DEMs, credentials or copied reference photography.

| File | Status |
| --- | --- |
| [receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json](receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json) | Original procedural terrain. Approved for isolated DEV/TST work by the workstream, not by the owner. Makes no geographic claim. |
| [receipts/SRC-AF-SYNTHETIC-GLACIER-001.json](receipts/SRC-AF-SYNTHETIC-GLACIER-001.json) | Original procedural glacier. Same approval. |
| [receipts/SRC-AF-SYNTHETIC-SEAICE-001.json](receipts/SRC-AF-SYNTHETIC-SEAICE-001.json) | Original procedural sea ice. Same approval. |
| [receipts/SRC-AF-PROCEDURAL-MATERIALS-001.json](receipts/SRC-AF-PROCEDURAL-MATERIALS-001.json) | Original procedural materials. Same approval. |
| [receipts/SRC-AF-ORIGINAL-LIGHTING-001.json](receipts/SRC-AF-ORIGINAL-LIGHTING-001.json) | Original lighting recipes. Same approval. |
| [arcticdem-rights-review.md](arcticdem-rights-review.md) | ArcticDEM: not acquired, needs owner approval. |

No external dataset has been acquired. An asset whose source has no approved receipt cannot be resolved.

A receipt is named `<receiptId>.json` and follows [source-receipt.schema.json](../contracts/schemas/source-receipt.schema.json). Descriptors record its SHA-256, so editing a receipt invalidates every descriptor that cites it: add a new receipt instead. Check one from `contracts/`:

```
python -m af_contracts validate ../sources/receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json
```

Follow [Factory instructions](../AGENTS.md) and [roadmap](../docs/roadmap.md).
