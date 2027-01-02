# AFR-15 — Iteration 2: dock drainage covers

Source revision: `ef01bab768e6a75b3675944d8c77b4df9be9009f`. Baseline capture PR [#1331](https://github.com/wvsever/IceCrisis/pull/1331) was still open at inspection; its [capture run](https://github.com/wvsever/IceCrisis/actions/runs/53268618914) had no artifacts. No photographic comparison or measured visual gain is claimed.

Source-level finding: the concrete jetty and the modular quay draw their long drainage covers as solid rectangular metal boxes. Replace them with a shared, dimensioned steel frame, a shadowed inset and regularly spaced crossbars at LOD0, a reduced frame/inset at LOD1 and no fitting at LOD2. The existing deck is retained beneath the visual inset; there is no actual trench, geometry cutout or collision change. The 20 m modular quay has open-ended covers for repeatable tiling. The 26 m concrete jetty has closed ends. Both retain their original centre and plan dimensions, with a top height of 12 mm above the deck. Apply existing snow masks.

Run `python -m unittest af_producer.tests.test_harbour_drainage` from arctic-factory/producer using the configured CPU interpreter. Tests check finite geometry, dimensional bounds, LOD reduction, spacing and repeatability; they were added but not executed locally in this connector session.

Use the original harbour baseline and matched quay-deck and overhead images after the capture route is available. Inspect close-up appearance, snow cover, aliasing and whether the bar spacing reads naturally, then adjust only where evidence supports it. Retain all original screenshot receipts. No new rendering backend, dependencies, imported photographs or gameplay changes.
