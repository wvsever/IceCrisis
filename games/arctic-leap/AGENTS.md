# Arctic Leap agent instructions

Read the root AGENTS.md for lossless transfer and exact-head verification; its 2D sprite rules do not apply here. Do not edit root 2D assets, workflows or manifests. Own a single canonical asset ID and a dedicated branch/PR; reconcile main and other workstreams before starting. Never overwrite another agent's revision.

**Production stop (#60/#70):** local structural preflight remains available; do not use direct candidate Git refs, cooperative claim mutations or ordinary PRs as production publication authority. The transactional core and projection worker are internal, not an activated agent service. No agent may provision its own authority database, policy or privileged credential. Independent acceptance requires the operator-trusted publication receipt and exact PR binding. See docs/production-authority.md. Do not start production until repository protection and the authenticated authority are verified.

Phase 1: candidate models only. Follow factory/manifest.json and factory/candidate.schema.json; see docs/factory-contract.md. Submit complete immutable revisions under candidates/<category>/<id>/<revision>/; no test geometry, placeholders, sprites as bear models, external runtime URIs, or unlicensed art. Source and runtime must both be actual files. Do not promote to assets/; promotion is deliberately disabled. Independent artistic and runtime acceptance are separate gates, neither implemented by structural QA. Evidence is not approval.

Use the root Git blob transfer procedure for actual binary bytes; do not pass 3D paths to the 2D scoped publisher. Verify committed byte hashes and exact PR head; use the dedicated Arctic Leap structural QA. Report unresolved findings and do not claim readiness from a green structural check.
