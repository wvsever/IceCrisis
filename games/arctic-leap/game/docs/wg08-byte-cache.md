# WG-08.5 — Encoded asset byte cache

Refs #612, #588. The opt-in cache is an implementation primitive, not a change to the live loader or a GPU benchmark.

- One explicit owner per session or immutable build scope; no global or cross-user storage. The caller must supply a stable key containing the resolved asset URL, stage and immutable revision/content identity. Never key by model ID alone or reuse a key after bytes change.
- Concurrent loads of one key share one producer; each consumer receives an independent ArrayBuffer. Failed loads are not retained. Individual cancellation does not abort peers; owner closure aborts all producers and fences late results.
- Caller supplies entry, retained-byte and pending limits. Full pending admission rejects new keys (existing keys may join); the integration must schedule or retry rather than silently bypassing the bound. Completed entries use deterministic LRU; oversized data is served but not cached. No production limits are selected without representative workload evidence.
- Diagnostics count requests, joins, evictions, bypasses and exact retained encoded byte lengths. They do not measure peak JS memory, browser HTTP cache, temporary copies, decoded data, GPU memory or actual network transfers.
- Close after owner teardown; no reuse after closure. GLTF decoding, GPU uploads, canonical asset validation and dependency tracking remain separate. The cache must not become an alternative asset authority or accept stale DEV/TST/PRD bytes.

ENV-02 #597 changes loader.ts; integrate only once its exact asset identity contract is reconciled. The current playable loader does not use this cache. Benchmark copy overhead, cold/warm transfer/decode stages and retained memory before enabling it.
