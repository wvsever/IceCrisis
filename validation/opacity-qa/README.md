# Independent opacity and anchor QA — issue #16

## Scope and reproducibility

Pinned main commit: `30606e61702eab20c273a2ade0990d51b423f345`. The current manifest defines 22 sheets, 168 occupied cells. The independent pass decoded the compressed IDAT streams and reconstructed PNG row filters for the 20 current canonical sheets (152 occupied cells), seven original reference PNGs, and four historical candidate variants. It did not rely on prior validation reports for these counts. Manifest-preferred paths were assets where present; candidates otherwise. Missing consultant-b and colleague-b. Historical duplicates not counted toward target. Other physical candidate duplicates or unrelated PNGs were not exhaustively enumerated in this remote pass; the new Python tool enumerates all PNGs in assets, candidates and references.

For each canonical cell: nonzero foreground, fully opaque foreground percentage, fraction with alpha below 128, an interior screen (alpha below 250 among pixels with nonzero alpha at the center and eight offsets +/-3 pixels), alpha bounding box, minimum clear margin and cell-local bottom. This remote screen is deliberately distinct from the reusable Python tool's more conservative full 7x7 erosion. Percentages below use remote screen, not semantic material masks. Source original sheets have no asserted canonical grid.

## Results (exact source blob IDs)

| Sheet | Git blob | Fully opaque foreground % | Interior below 250 % | Minimum margin px | Standing bottom / cell height |
|---|---|---:|---:|---:|---|
| assets/characters/lead-a.png | c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0 | 73.5–79.9 | 1.3–1.8 | 35 | 565/600 |
| assets/characters/lead-b.png | bae184e0645a2ac8e6412ea5a13fed865b676199 | 68.1–79.4 | 0.6–1.7 | 35 | 565/600 |
| assets/characters/developer-a.png | f5a0a4105f3473ce7044fbf5e02a927eaa4d685f | 0 | 13.2–19.3 | 37 | 503/543 |
| assets/characters/developer-b.png | 8527c77a93ac328ffdec07403b45eac796bf4036 | 0.6–1.0 | 2.2–4.1 | 26 | 503/543 |
| assets/characters/cub-a.png | b2e6190fc9dedefcc92f771b414a6ac0177335bb | 0.4–0.5 | 1.1–1.9 | 73 | 470/543 |
| assets/characters/cub-b.png | 46b570224ea0690584888b91c6e9b69e3a6a8e48 | 0–0.1 | 3.1–5.6 | 26 | 470/543 |
| assets/characters/project-manager-a.png | 0f9abed3e0b0406886c1e352680cec49e97c6436 | 84.1–87.2 | 0.3–0.5 | 35 | 565/600 |
| assets/characters/project-manager-b.png | 116ff96a714b4fad900f01eac2faf5d76f4ae95a | 82.0–87.8 | 0.2–0.4 | 27 | 565/600 |
| candidates/characters/rescuer-a.png | 4673387e125f3c32ea20fdffbaa436f8c2ea5377 | 0.5–0.8 | 1.2–2.0 | 23 | 520/543 |
| candidates/characters/rescuer-b.png | 70a77f9e1913499e77f64059fd639c40209309c4 | 88.5–90.2 | 0.2–0.5 | 22 | 521/543 |
| candidates/characters/consultant-a.png | a9126ab7e5f689ef87ab907f6347c97a7950adbc | 0.3 | 3.8–5.3 | 22 | 521/543 |
| candidates/characters/colleague-a.png | db3dd21c8abf83be47d35865182153b3a017703f | 0.2–0.3 | 1.8–2.5 | 26 | 511/543 |
| candidates/characters/auditor-a.png | 10ed5f2af13a220ee5c16324df9529f430e7f219 | 0.3–0.5 | 4.3–5.6 | 74 | 470/544 |
| candidates/characters/auditor-b.png | 89c6c897ff5678f00fb22e3fb41b217597280d0f | 0.4–0.9 | 4.4–6.2 | 26 | 470/544 |
| assets/environment/floes-wide.png | e5172b3c63008af8d98e59e958a8fc12dcba75d2 | 92.1–93.6 | 0.1–0.3 | 22 | n/a |
| assets/environment/berg-wide.png | 0081c5ccf8932f357e03387e1abed0fdbd295909 | 98.4–98.6 | 0.0 | 27 | n/a |
| candidates/environment/floes-tall.png | c1818f6febb0d9c5f1c34b27b2b31d01ea6f8497 | 89.5–94.1 | 0–0.5 | 53 | n/a |
| candidates/environment/berg-tall.png | 8b0e83a0368d6c1431a3561407554076fd79410c | 87.6–88.3 | 3.8–4.7 | 44 | n/a |
| assets/environment/breakup.png | e5ed51a4991eb89564b9617c2209c3931571c1d0 | 83.4–96.4 | 0–0.1 | 24 | n/a |
| assets/ui/achievement-badges.png | 1f25bf4fd32f313776a2665f96293fa867333d60 | 93.0–93.5 | 0.5–0.7 | 22 | n/a |

Every decoded canonical PNG is RGBA and at least 1448x1086. All expected occupied cells contain foreground; both berg unused cells have zero nonzero pixels; minimum margins meet 20 px. No boundary clipping established by this check. Foreground may contain unrelated connected shapes even within the permitted margin. No blanket opacity threshold or art modification is justified.

## Agent correction queue

- Developer agent: prioritize final A (0% alpha255, interior below250 = 13.2–19.3%; candidate A e0a61c7d4f205721419b1b5a3814ef4550c8c83a = 2.1–3.0%). Inspect opaque coat, trousers and fur interiors against light/dark backgrounds and separate source opacity from antialiasing. Do not revert to historical candidate solely on alpha statistics; it has separate artistic defects. Final B = 2.2–4.1%. Keep approved files until an independently reviewed replacement.
- Rescuer agent: striking A/B alpha255 mismatch (A 0.5–0.8%, B 88.5–90.2%), but interiors are predominantly near opaque; inspect composited transitions and avoid global thresholding. A ground bottom 520/543, B 521/543. Swimming bottoms 458/457 and dive 348; verify semantic waterline and poses, not bbox equality.
- Consultant and colleague agents: test A against generated B for compositing continuity; missing B prevents acceptance. Consultant walk frame1 and walk frame2 interior screen 5.3%, 5.2%; colleague ground baseline 511/543; consultant 521/543. Preserve appearance.
- Auditor agent: investigate B swim0 6.2%, dive 5.9% below250; preserve intentional edges and distinguish genuine dive. Swim bottoms 418 and 388/544; inspect semantic waterline and anchor. A/B standing 470/544.
- Cub agent: existing A/B baseline 470/543, swim bottoms both 365; B interior below250 3.1–5.6%. Preserve accepted art; verify contrast and role-specific anchor.
- Lead/PM mapping agent: both standing 565/600; matching anchors do not resolve incorrect identity in PM assets. Preserve existing approved assets until independently corrected.
- Mobile ice agent: wide berg interior near-opaque, tall berg 3.8–4.7% screen. Ice translucency may be deliberate. Compare top surface against actual collision footprint; do not threshold.
- Badge/UI agent: all 12 badge cells independently decoded; minimum margin 22px, alpha255 93–93.5%, low-alpha foreground (<128) 2.2–2.3%, interior below250 0.5–0.7%; no new structural reason to revoke existing approval. Actual UI-scale legibility still requires visual confirmation.

## Anchor comparison

Normalized standing bottom varies between 86.4% (auditor), 86.6% (cub), 92.6% (developer), 94.2% (lead/PM), 94.1% (colleague), and 95.8–96.0% (rescuer/consultant). This is a reproducible geometric difference, not proof of bad rendering: role scale and runtime anchor metadata may deliberately differ. Grounded frames within each A sheet are internally consistent. B standing frames are also stable. Jump bottoms are lead/PM 485/600, developer 422/543, rescuer 424/543, auditor 410/544, cub 395/543. Do not force jumping or swimming to ground baseline. Waterline must be identified from anatomical or engine metadata; no authoritative runtime destination rectangles were supplied in the asset repository.

## Tool and remaining evidence

Run from checkout:
```sh
python -m pip install -r requirements.txt
python tools/artwork_qa.py --out /tmp/ice-crisis-qa
python -m unittest discover -s tools -p 'test_artwork_qa.py'
```
The read-only QA tool computes full histograms, eroded interior distributions, connected components, hidden RGB (not visible by itself), margins, bounding boxes and normalized anchor proxies. It exports light/dark/water contact sheets and walk/swim GIFs at configurable cell heights. Defaults 96/48 px are illustrative, not verified runtime sizes. It inventories physical PNGs even when not in manifest. Automated checks never approve art. Components are review candidates, particularly for ice fragments or intentional accessories; halos require visual inspection.

`interior-alpha-screen.png` is a Python-generated heatmap of the measured remote interior screen. It is not a composite of sprite imagery or proof of visual acceptance. Actual binary PNG was base64-encoded in Python, uploaded through Git Blob API and returned SHA checked against locally calculated Git SHA-1: `dba2e3f5c05c276bfbb3205339b5d954c66c3959`. Repository bytes were fetched again by SHA after tree commit. No source artwork changed.

**Remaining verification:** Direct repository checkout is unavailable from the Python environment (network DNS blocked), so full-resolution source PNGs were decoded in the connector execution environment instead. Python full asset analysis, connected-component/halo adjudication, composited comparisons and GIF generation were not run on the full real artwork in this session. The heatmap is the only generated review binary actually transferred. No claims of visual acceptance or true gameplay scale are made. Independent artist/runtime review remains necessary; no assets are promoted and issue #16 is not closed.
