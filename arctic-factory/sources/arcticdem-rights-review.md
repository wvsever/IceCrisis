# ArcticDEM rights review

Review date: 2026-12-30. Reviewer: AF-DATA workstream agent, not a lawyer and not the owner.

**Decision: not acquired, needs owner approval.** No ArcticDEM file was downloaded and no receipt exists for it.

**Finding:** the Polar Geospatial Center (PGC) states that ArcticDEM is published under CC BY 4.0 and may be used, distributed and modified without permission. That would allow a modified crop in the game with attribution. The points under "Open before acquisition" still need an answer.

## What was read

Pages were read on 2026-12-30 through a fetch service that extracts text and often returns a stored copy. The copy date is when that service last retrieved the page. Check the live wording again on the day of any acquisition.

| Page | Copy date | Relevant content |
| --- | --- | --- |
| [PGC DEM products guide](https://www.pgc.umn.edu/guides/stereo-derived-elevation-models/pgc-dem-products-arcticdem-rema-and-earthdem/) | 2026-12-28 | "ArcticDEM and REMA data are published under the Creative Commons Attribution 4.0 International Public License (CC-BY-4.0)"; data "may be used, distributed, and modified without permission". Provided "AS IS". |
| [ArcticDEM product page](https://www.pgc.umn.edu/data/arcticdem/) | 2026-12-28 | Names no licence itself. Requires following the acknowledgement policy. Alaska data after June 2022 is not public. |
| [AWS Open Data registry](https://registry.opendata.aws/pgc-arcticdem/) | not stated | Licence: "Creative Commons Attribution 4.0 International (CC BY 4.0)". |
| [PGC acknowledgement policy](https://www.pgc.umn.edu/guides/user-services/acknowledgement-policy/) | 2026-12-25 | Required credit and citation. Says nothing about commercial use or redistribution of DEMs. |
| [EOCL licence FAQ](https://www.pgc.umn.edu/guides/commercial-imagery/eocl-license-pgc-faq/) | 2026-12-07 | Public ArcticDEM and REMA releases "will continue to be publicly available without restrictions". Custom DEMs and DEMs made from licensed imagery are restricted. |
| [PGC stereo usage guidelines](https://www.pgc.umn.edu/guides/stereo-derived-elevation-models/stereo-usage-guidelines/?print=pdf) | not stated | Exempts the public ArcticDEM and REMA products from the imagery licence. |
| [CC BY 4.0 legal code](https://creativecommons.org/licenses/by/4.0/legalcode.en) | 2026-12-29 | Sections 2(a)(5), 3(a) and 5, summarized below. |

**Could not be read:** the dataset record on Harvard Dataverse, [doi.org/10.7910/DVN/3VDC4W](https://doi.org/10.7910/DVN/3VDC4W). The first attempt was rate-limited and the second could not read the site's robots.txt. Any licence or terms shown there are unknown to this review.

## Terms that would apply

- **Use, modification, redistribution:** permitted by CC BY 4.0 as stated by PGC. The PGC pages do not mention commercial use explicitly; CC BY 4.0 has no non-commercial condition.
- **Attribution (3(a)):** keep the creator credit, copyright notice, licence reference and warranty disclaimer; say that the data was changed; include or link the licence.
- **Downstream (2(a)(5)):** no additional terms and no technological measures that restrict recipients' rights in the licensed material. This matters if game assets ship under other terms or with copy protection.
- **Citation:** Porter, Claire, et al., 2023, "ArcticDEM, Version 4.1", https://doi.org/10.7910/DVN/3VDC4W, Harvard Dataverse, V1, [Date Accessed].
- **Credit:** "DEMs provided by the Polar Geospatial Center under NSF-OPP awards", followed by 1043681, 1559691, 1542736, 1810976 and 2129685. The page was read as extracted text, so copy the exact wording from the policy page when acquiring.

## Technical facts for a later receipt

From the PGC products guide, for the version 4.1 mosaic: EPSG:3413; heights in metres above the WGS84 ellipsoid, not sea level; nodata −9999; resolutions 2 m, 10 m, 32 m, 100 m, 500 m and 1 km. Over Greenland the ocean is masked, sea surface height was added, and tiles are registered to the 10 m GrIMP v2 DEM. Outside Greenland, water areas are filled from Copernicus DEM GLO-30.

A crop therefore needs a documented conversion from ellipsoidal height to the scene's Y = 0 sea level. It will contain no usable seabed.

## Open before acquisition

1. The owner approves the use, the exact product, tile and crop, and where the raw file is stored.
2. Someone reads the Dataverse record and resolves any difference from the PGC statement.
3. The owner decides where the attribution and change notice appear in each game, and confirms the 2(a)(5) condition fits the distribution terms.
4. The GrIMP v2 and Copernicus GLO-30 contributions are checked for separate notices. This review did not examine their terms.
5. A source receipt records the exact tile, URL, date, extent, byte size and SHA-256. The validator rejects an approval without them.

Until then the reference landscape uses the original terrain covered by [SRC-AF-SYNTHETIC-TERRAIN-001](receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json).
