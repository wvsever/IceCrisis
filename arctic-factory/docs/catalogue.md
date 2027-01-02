# Canonical catalogue

IDs and categories, not a registry of revisions. Which entries a producer can make today is the `status` in [catalogue.json](../contracts/catalogue.json); icebergs are made as part of AF-SEAICE-001, the fjord and its mountains as part of AF-TERRAIN-001. AF-01–13 are categories; concrete assets get stable IDs such as AF-TERRAIN-001. AF-ARCH implements the machine-readable inventory and validates uniqueness before production.

| Category | Target | Example first ID | Dependency |
| --- | --- | --- | --- |
| AF-01 | Terrain tiles | AF-TERRAIN-001 | Original synthetic source; a DEM needs a licence and approval |
| AF-02 | Mountain ranges | AF-MOUNTAIN-001 | Terrain |
| AF-03 | Fjords and valleys | AF-FJORD-001 | Terrain |
| AF-04 | Glaciers and crevasses | AF-GLACIER-001 | Terrain, ice materials |
| AF-05 | Icebergs | AF-ICEBERG-001 | Ice materials; coordinate existing approved model |
| AF-06 | Sea ice and pressure ridges | AF-SEAICE-001 | Snow/ice materials; coordinate existing floe |
| AF-07 | Snow-covered landscapes | AF-SNOWFIELD-001 | Terrain and masks |
| AF-08 | Rocky coastlines and cliffs | AF-COAST-001 | Terrain, rock materials |
| AF-09 | Ice caves and tunnels | AF-CAVE-001 | Ice materials; game clearance |
| AF-10 | Settlements and landmarks | AF-LANDMARK-001 | Terrain, licensed source or original design |
| AF-11 | Environmental PBR | AF-MATERIAL-001 | Original or licensed maps |
| AF-12 | Sky and HDR lighting inputs | AF-LIGHT-001 | Licensed HDRI or original recipe |
| AF-13 | Cinematic compositions | AF-LANDSCAPE-001 | Exact accepted component revisions |

IDs in use beyond the first of a category. AF-LANDMARK-001 stays reserved for a unique landmark.

| Category | Target | ID |
| --- | --- | --- |
| AF-10 | Greenlandic and Norwegian houses | AF-HOUSE-001 |
| AF-10 | Drilling platforms | AF-PLATFORM-001 |
| AF-10 | Static ships | AF-SHIP-001 |
| AF-10 | Harbour, storage and settlement scenery | AF-PROP-001 |
| AF-08 | Boulders, ledges, arches, sea stacks and cairns | AF-ROCK-001 |
| AF-06 | Ice blocks, spires, arches and walls, and built snow | AF-ICEFORM-001 |
| AF-06 | Ridge and edge kits for any convex floe outline | AF-SEAICE-002 |
| AF-07 | Trees, shrubs, grass and driftwood | AF-PLANT-001 |
| AF-10 | Camps, stores and supplies, and what is left of them | AF-PROP-002 |
| AF-10 | Gates, barriers, signs, ramps and targets for a course | AF-COURSE-001 |
| AF-10 | Ruined walls, arches, stones and wrecks | AF-RUIN-001 |
| AF-10 | Research station, power, radio and roadside things | AF-STATION-001 |
| AF-10 | Norwegian and Greenlandic houses generated from [definitions](structure-definitions.md) | AF-HOUSE-002 |
| AF-10 | Research stations generated from definitions: modules, raised halls, linked stations, outposts | AF-STATION-002 |
| AF-10 | Quays and bridges made from structure definitions | AF-HARBOUR-001 |
| AF-10 | Office buildings made from structure definitions | AF-OFFICE-001 |
| AF-10 | Halls, silos, tank farms and process plant made from structure definitions | AF-INDUSTRY-001 |
| AF-10 | Ships and boats made from structure definitions | AF-SHIP-002 |
| AF-10 | Arrangements of rock, ice, snow and plants made from structure definitions | AF-NATURE-001 |
| AF-10 | Bridges, causeways, guard walls, marker stones and snow cuttings of Norwegian roads | AF-ROAD-001 |
| AF-01 | Review islet for single objects | AF-TERRAIN-002 |
| AF-01 | Surveyed skerries of the Atlantic road near Storseisundet | AF-TERRAIN-003 |
| AF-11 | Structure surfaces: painted wood, steel, concrete, roofing | AF-MATERIAL-002 |
| AF-13 | Fjord settlement with harbour, ships and platform | AF-LANDSCAPE-002 |
| AF-13 | Glacier bay for Last Bear Standing | AF-LANDSCAPE-004 |
| AF-13 | Way home for Arctic Rescue | AF-LANDSCAPE-005 |
| AF-13 | The Atlantic road near Storseisundet, for Bear Left Rally | AF-LANDSCAPE-007 |
| AF-13 | Working harbour made from structure definitions | AF-LANDSCAPE-008 |
| AF-13 | Industrial estate made from structure definitions | AF-LANDSCAPE-009 |
| AF-13 | Object review scene, generated on demand | AF-LANDSCAPE-003 |

Reserved for the [games on foot](../../docs/programme/photographic-visuals.md); planned, nothing exists yet.

| Category | Target | ID |
| --- | --- | --- |
| AF-08 | Rocky shore with snow, landing place | AF-COAST-002 |
| AF-09 | Snow shelter and hollow of blue ice | AF-CAVE-002 |
| AF-11 | Close-up snow, sea ice, broken edge, wet rim, slush | AF-MATERIAL-003 |
| AF-10 | Head office, car park, chargers, fence, hedges, lamps and trees | AF-LANDMARK-001 |
| AF-13 | Head office and car park on a frozen fjord | AF-LANDSCAPE-006 |

First milestone: a small dependency-complete reference fjord, not all categories. Select terrain, coastal cliffs, glacier, rock/snow/ice materials and lighting recipe; reuse only existing explicitly authorized models when permitted. No requirement to generate every catalogue entry before initial visual qualification. Entries start as `planned` and become `producer` when code makes them; register concrete revisions with source and stage receipts rather than inventing approved assets.
