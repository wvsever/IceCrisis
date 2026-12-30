# Source data and licensing

Candidate sources (not yet licensed or acquired for this repository): [ArcticDEM](https://www.pgc.umn.edu/data/arcticdem/), [Polar Geospatial Center data access](https://www.pgc.umn.edu/data/), [Poly Haven](https://polyhaven.com/) for candidate HDRIs/materials, and original procedural assets. Check actual upstream terms and per-item restrictions at acquisition time; a provider name or public URL is not a licence.

AF-DATA must produce a per-input receipt: exact dataset/product/edition/tile ID, URL, retrieval date, spatial extent, CRS, vertical reference, resolution, nodata policy, byte size and SHA-256, licence text/URL and version, attribution, modification and redistribution rights, access requirements, and approval decision. Record transformation tools, resampling, clipping, void filling and normalization. Prefer smallest useful test crop; distinguish source data from generated derivatives.

No bulk raw datasets in Git. Use only authorized storage and deterministic bounded acquisition for production; record immutable hashes and cache keys. CI must not depend on unpinned live downloads; use synthetic small fixtures for contract tests, explicitly marked as fixtures. No credentials in repos or public receipts. Preserve required notices with distributed derivatives.

Reference photography is link-only unless owner and rights explicitly authorize another use; do not embed, download or bundle it under the existing reference restrictions. Do not claim geographic fidelity for artistic edits. Document vertical exaggeration, modified valleys, glaciers and shoreline changes; describe the first scene as Greenland-inspired unless its actual geography is verified.

Licence uncertainty, missing source hash, blocked acquisition or incompatible redistribution rights stops publication and triggers review; use an approved substitute, never silently change provenance.
