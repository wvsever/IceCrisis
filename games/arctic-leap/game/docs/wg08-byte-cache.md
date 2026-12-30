# WG-08.5 — Encoded asset byte cache

Refs #612, #588. The opt-in cache is an implementation primitive. The game does not use it: see the measurement at the end.

- One explicit owner per session or immutable build scope; no global or cross-user storage. The caller must supply a stable key containing the resolved asset URL, stage and immutable revision/content identity. Never key by model ID alone or reuse a key after bytes change.
- Concurrent loads of one key share one producer; each consumer receives an independent ArrayBuffer. Failed loads are not retained. Individual cancellation does not abort peers; owner closure aborts all producers and fences late results.
- Caller supplies entry, retained-byte and pending limits. Full pending admission rejects new keys (existing keys may join); the integration must schedule or retry rather than silently bypassing the bound. Completed entries use deterministic LRU; oversized data is served but not cached. No production limits are selected without representative workload evidence.
- Diagnostics count requests, joins, evictions, bypasses and exact retained encoded byte lengths. They do not measure peak JS memory, browser HTTP cache, temporary copies, decoded data, GPU memory or actual network transfers.
- Close after owner teardown; no reuse after closure. GLTF decoding, GPU uploads, canonical asset validation and dependency tracking remain separate. The cache must not become an alternative asset authority or accept stale DEV/TST/PRD bytes.

## Measurement and decision (30 December 2026): not wired

The built game with the five approved models (10 files, 16,590,912 bytes), Chromium headless, local server, 4 shared CPU cores, software rendering. These are transfer and CPU figures on a loopback connection, not a statement about real networks or graphics hardware.

What a repeat load cost in the real game before scenes shared one library (#588). "Transferred" is the browser's `transferSize`, "all files" is first request to last answer:

| Server caching | Load | Transferred | All files |
| --- | --- | --- | --- |
| `no-cache` with ETag | first | 16,593,912 bytes | 101 to 145 ms |
| `no-cache` with ETag | WebGL fallback, recovery | 3,000 bytes (headers of ten 304 answers) | 124 ms, 96 ms |
| `max-age=600` | first | 16,593,912 bytes | 87 to 111 ms |
| `max-age=600` | WebGL fallback, recovery | 0 bytes | 41 ms, 28 ms |

One recovery took 11.8 to 12.6 s in total, so its repeat load was at most 1 % of it.

The stages alone, median of 7 rounds in a production bundle with the same loader and `AssetByteCache`, `no-cache` / `max-age=600`:

| Stage | Time |
| --- | --- |
| Fetch past the HTTP cache | 109 / 108 ms |
| Fetch with a warm HTTP cache | 79 / 60 ms |
| Copy all bytes once | 5.4 / 4.7 ms |
| Byte cache, first load | 92 / 73 ms |
| Byte cache, hit | 5.1 / 5.1 ms |
| GLTF decoding, which a hit does not avoid | 217 / 222 ms |

The cache would retain 16.6 MB for the whole session and save less than 0.1 s on a rare fallback or recovery.

Since #588 even that is gone: a session loads its models once, and fallback and recovery request nothing (measured: 0 repeat requests in all four cases). A cache with one owner per session would never have a hit. Loads in a later session are covered by the HTTP cache, provided that the host sends an ETag or a lifetime; the cache must not outlive its session anyway.

**Recommendation:** keep the loader without this cache. No limits were chosen, because no workload needs them. Measure again only if one session has to load the same encoded file more than once, for example models streamed in and out along a longer course.
