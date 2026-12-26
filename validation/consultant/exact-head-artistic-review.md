# Consultant paired-sheet review — exact PR head

Refs #16. Draft #19, inspected head `128e9ec1167bcf992fd70656bdcd6abccb5ab14f`, main base `30606e61702eab20c273a2ade0990d51b423f345`. Existing candidates were fetched in Base64 from this exact commit and directly viewed. PNG IDAT data were independently decoded and all scanline filters reversed to inspect the actual RGBA alpha channel. This is a new static review, not independent artistic acceptance or runtime playback.

- Sheet A blob `36b5983b9607fc4ab62aaf8b8ed6d9af33dcb59a`
- Sheet B blob `9ed48dfc2f5ea43419905203658e497254d7bc4a`

Both PNGs are 1448 × 1086, 8-bit RGBA, non-interlaced, 4 × 2, with sixteen occupied cells and minimum clear margins of 22 px. Cell dimensions are 362 × 543. Bounds below are inclusive, zero-based within each cell.

## Opacity diagnosis

A core pixel is one whose complete 7 × 7 neighborhood is nonzero alpha, including the center. This operational definition intentionally excludes most antialiased silhouette boundaries but is not a semantic body segmentation. Counts are actual decoded pixel values, not the earlier report's differently defined core metric.

| Sheet | Core pixels | Alpha 1–249 | Alpha 250–254 | Alpha 255 |
|---|---:|---:|---:|---:|
| A | 561103 | 19163 | 541792 | 148 |
| B | 469696 | 14358 | 9158 | 446180 |

Sheet A: 96.56% of the core is near-opaque (250–254); 3.42% is below 250. Modal values in every cell are 252 and 253 (98.8–99.2% opacity). Sheet B: 94.99% of the core is fully opaque. Therefore the very low exact-255 count in A does not by itself establish materially transparent bodies. Preserve the current edge alpha and RGB; do not threshold all partially transparent pixels or globally flatten alpha. Verify on contrasting runtime backgrounds before deciding whether local interior normalization is necessary.

### Per-frame counts

| Frame | Core | Alpha 1–249 | Alpha 250–254 | Alpha 255 |
|---|---:|---:|---:|---:|
| idle | 78422 | 2377 | 76027 | 18 |
| walk0 | 77386 | 3129 | 74227 | 30 |
| walk1 | 72397 | 2945 | 69418 | 34 |
| walk2 | 58405 | 1866 | 56528 | 11 |
| walk3 | 70362 | 2540 | 67805 | 17 |
| walk4 | 62846 | 2044 | 60787 | 15 |
| walk5 | 60965 | 2073 | 58877 | 15 |
| tense | 80320 | 2189 | 78123 | 8 |
| alert0 | 76751 | 1911 | 1408 | 73432 |
| alert1 | 68385 | 1784 | 1155 | 65446 |
| cheer | 82940 | 2219 | 1547 | 79174 |
| jump | 74259 | 2083 | 1327 | 70849 |
| swim0 | 26728 | 825 | 682 | 25221 |
| swim1 | 29170 | 1116 | 762 | 27292 |
| sink | 70065 | 3545 | 1521 | 64999 |
| dive | 41398 | 875 | 756 | 39767 |

Reproduction (Python, Pillow, run from checkout):

```python
from PIL import Image, ImageFilter
from collections import Counter
for sheet in "ab":
    im = Image.open(f"candidates/characters/consultant-{sheet}.png")
    assert im.mode == "RGBA" and im.size == (1448, 1086)
    for i in range(8):
        x, y = (i % 4) * 362, (i // 4) * 543
        a = im.crop((x, y, x + 362, y + 543)).getchannel("A")
        mask = a.point(lambda v: 255 if v else 0)
        core = mask.filter(ImageFilter.MinFilter(7))
        counts = Counter(v for v, m in zip(a.getdata(), core.getdata()) if m)
        print(sheet, i, sum(counts.values()), sum(counts[v] for v in range(1, 250)),
              sum(counts[v] for v in range(250, 255)), counts[255])
```

This reproduction snippet is provided for checkout validation; it was not executed in the local Python environment because the connector's binary payload cannot be mounted there in this session.

## Visual and anchor findings

- Identity and attire: recognizable scarf, sunglasses, charcoal winter overcoat, trousers and boots across the pair. Keep these details, adult stocky proportions and existing lighting. Retain the distinct idle, tense, alerts, cheer, jump, sink and dive unless a later comparison exposes material defects.
- Walk: all eight A cells have an inclusive bottom alpha bound of y=520, so there is no gross baseline drift. walk0 and walk3 both show forward-extended boot silhouettes, with opposing arm silhouettes but insufficiently unambiguous alternating foot contact; walk2 and walk5 are close single-support silhouettes. The coat occludes hip/leg identity. The projected torso angle changes between the two half-cycles. A genuine alternating redraw is preferable to simply reordering, mirroring or rotating existing frames. Explicitly establish left contact → left loading → left passing → right contact → right loading → right passing, with planted supporting boot, opposite arm swing, limited bob, and consistent three-quarter perspective.
- Swim: both poses are genuinely horizontal, unlike the missing/incomplete earlier sheet. However both have the farther paw extended forward and nearer paw bent below the body, which reads as a small change in reach rather than a complementary stroke. Redraw swim1 with a different near/far arm configuration and complementary kick, preserving the same head/body scale. Swim0 bounds (23,206)–(338,386); swim1 bounds (22,198)–(338,394). Their bounding box vertical centers coincide at y=296, but this is not proof of a stable runtime waterline; check the head/torso anchor and waterline in the engine.
- Sink is recognizably feet-first/upright with raised paws; dive is a distinct articulated head-first diagonal with extended paws. Preserve these distinctions.
- No live desktop/mobile gameplay execution, engine anchor verification or improved artistic binary was produced in this review. Existing simulated GIFs remain useful for comparison but cannot establish runtime acceptance.

## Disposition

REQUIRES CORRECTION. Keep PR draft; preserve both existing PNGs. Remaining work: genuine gait and swimming phase redraw, paired gameplay-scale loop comparison against the exact existing blobs, structural/alpha rerun, independent review, and verified binary publication using AGENTS.md and tools/transfer_binary.py. Do not promote or close issue #16.
