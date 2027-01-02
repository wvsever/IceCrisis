# Bear Left Rally — Norwegian Grand Stage: photographic reference atlas

Status: DEV design proposal, 2027-01-01. No stage implementation or visual acceptance is claimed.

## Intent

Build a continuous 32 km fictional composite rally stage from recognisable **real Norwegian landmarks**, rather than generic scenery. Existing Norwegian courses are invented (see [game README](../README.md)); preserve their IDs and saved ghosts. Add a new stage when implemented. Do not market the composite as a real continuous road: its reference sites are geographically separated. Preserve local landmark geometry wherever practical; only the connecting geography is invented. Distances, elevation, transition placement and season below are design targets, not surveyed measurements.

## Reference sequence

| Sector | Chainage | Primary real-world reference | Recognition anchor | Driving character |
|---|---:|---|---|---|
| 01 | 0–3 km | Hamnøy / Reine, Lofoten | Rorbuer, rocky islets, Storvalen bridge and jagged peaks | Narrow village asphalt |
| 02 | 3–7 km | Atlanterhavsveien | Storseisundet bridge's distinctive curved crest and low skerries | Fast exposed asphalt |
| 03 | 7–12 km | Bergsbotn, Senja | Road contouring steep fjord shores, distant mountain silhouettes | Sweeping technical asphalt |
| 04 | 12–17 km | Trollstigen, Rv63 | Eleven switchbacks, Stigfossen, stone bridge, valley geometry | Slow uphill technical asphalt |
| 05 | 17–22 km | Gamle Strynefjellsvegen, Fv258 | Narrow historical gravel road, stone bollards, lakes and rock walls | Loose gravel |
| 06 | 22–27 km | Sognefjellet, Fv55; Aurlandsfjellet | Ploughed snow walls and exposed alpine skyline | Snow/ice and wet asphalt |
| 07 | 27–32 km | Ørnevegen/Ørnesvingen, Geiranger | Descending hairpins, Geirangerfjord, distant Seven Sisters | Technical downhill asphalt |

One coherent late-spring/early-summer setting: coastal thaw, green valley, residual high-altitude snow; winter variant separately, not artificial instant biome changes. Target high point approximately 1,430 m; derive feasible slopes and length from route engineering rather than forcing the number. Use additional transitions where needed; revise chainage if authentic geometry demands it.

## Photographic register

Every link below is an actual source page containing a photograph or official gallery, not an AI-generated image. Wikimedia file pages provide original-resolution downloads and individual author/licence metadata. References were located by web research on 2027-01-01; the listed features are modelling targets, not claims that all features are visible in every photo. Exact image bytes have not been downloaded, hash-pinned or visually compared in-game.

### 01 — Hamnøy / Reine

- BLR-NO-P01 [Hamnøya of Reine, June 2022](https://commons.wikimedia.org/wiki/File:Hamn%C3%B8ya_of_Reine_in_Moskenes,_Nordland,_Norway,_2022_June.jpg) — settlement, mountain backdrop and shoreline; CC BY-SA 4.0. Camera location on file page: 67.946918, 13.137083.
- BLR-NO-P02 [Storvalen bridge](https://commons.wikimedia.org/wiki/File:Storvalen.jpg) — approach, bridge proportions, rocky shore; photographer Jiang Jiang, see file licence.
- BLR-NO-G01 [Official Reinehalsen gallery](https://www.nasjonaleturistveger.no/en/routes/lofoten/reinehalsen/) — relationship of Reine, Reinebringen and Reinefjord.

Reproduce red timber rorbuer with believable foundation heights and roofs, pier layout, island proportions, peak outlines and the bridge approach. Reconstruct from multiple angles; do not paste a photo as a backdrop.

**State (2 January 2027):** the stage `hamnoy` follows the real E10, one to one, from north of Hamnøy over Toppøya, Olenilsøya, Sakrisøya and Andøya to the junction at Reine: 5.3 km, 2.7 to 23 m over the sea, four bridges, at most 10% steep. Centreline, heights, shores, bridge lines, places and sizes of about 350 houses, fields of fish racks, trees near the road and the skyline come from Kartverket's 1 m height models through [`survey_hamnoy.py`](../../../arctic-factory/sources/survey_hamnoy.py). Compared by eye with two photographs of the Norwegian Scenic Routes (the harbour of Hamnøy in winter on the [Lofoten page](https://www.nasjonaleturistveger.no/en/routes/lofoten/), and Reine from Reinehalsen; looked at only, none kept): the outline of the peaks and the layout agree. BLR-NO-P01 and P02 could not be opened (Wikimedia refused the downloads). Colours, windows, decks, posts and boats are invented; the narrow width of the real bridges is missing. Since the same day 27 quays, five footbridges and jetties, one floating quay and a fill at Sakrisøya come from the surface model too, and the water mirrors houses and peaks; quays, boats and mirror were compared by eye with two photographs of the harbour of Hamnøy on the Lofoten page (none kept). The older, invented stage Lofoten stays.

### 02 — Atlantic Ocean Road

First version, 1 January 2027: the stage Atlantic Road, 3.2 km on measured ground, with `AF-LANDSCAPE-007` of the Arctic Factory. The sea has been open since the same day, in both builds: swell that breaks on the rocks with spray, calmer water behind the islands, and ferries. Not there yet: side wind.

Compared by eye on 1 January 2027 with the ten photographs on the [route page](https://www.nasjonaleturistveger.no/en/routes/atlanterhavsvegen/) of the Norwegian Scenic Routes (looked at only, none kept; the two Wikimedia pictures below could not be fetched). Place, outline and height of the islands are measured, and the layout agrees. Since then, after the winter photograph:

- Snow covers the islands almost whole, with a band of dark rock at the water.
- The rock is smooth, with long cracks. Before, it was rough and lumpy.
- Broken stone lies on the high banks of the road. Where they are and how steep comes from the height data; each stone is invented.
- The ferries follow two pictures that the owner sent on 1 January 2027 (not kept): a hull that is the same at both ends, open car decks, a sloping house with the wheelhouse on it, and a mast at each end. They are navy and white, as the owner asked, and carry no company's name or mark. The height of the waves, the depth of the sea and the way of the ferries are invented; no ferry crosses there in reality.

Since 2 January 2027 side wind in gusts from the sea pushes the car, most on the bridges. Its strength and the windsocks are invented.

Since 2 January 2027 it has brown heath, grass and bushes, the real houses in red and white, the other islands and the mountains near by, compared by eye with eighteen photographs of the same route page and its stopping places (looked at only, none kept). Places and heights come from Kartverket's height models and register of buildings through [`survey_atlantic_surroundings.py`](../../../arctic-factory/sources/survey_atlantic_surroundings.py); colours and plants are invented after the photographs. Snow is left only in hollows. `AF-LANDSCAPE-007` with its white islands is no longer used by the game.

Still missing:

- The footbridges beside Myrbærholmbrua, the walkway and the curved café on Eldhusøya, car parks, and banks that look like blasted rock up to the edge of the road.

- BLR-NO-P03 [Storseisundet bridge, eastward view](https://commons.wikimedia.org/wiki/File:Storseisundet_bridge.jpg) — public domain dedication by Iwoelbern; bridge deck silhouette, crest, pillars, curvature.
- BLR-NO-P04 [Atlantic Ocean Road, Storseisundet overview](https://commons.wikimedia.org/wiki/File:Atlantic_Ocean_Road.jpg) — photographer CHG; verify exact licence on file page.
- BLR-NO-G02 [Norwegian Scenic Routes galleries](https://www.nasjonaleturistveger.no/en/routes/) — Atlantic Road route imagery and mapping.

Preserve bridge span arrangement, approach embankments, water openings, guardrails and crest profile. Crosswinds and wave spray may vary independently of landmark geometry. Road and bridge collision must match visuals.

### 03 — Senja

- BLR-NO-P05 [Fv862 at Bergsbotn, September 2015](https://commons.wikimedia.org/wiki/File:Fv862_road_at_Bergsbotn,_Senja,_Troms,_Norway,_2015_September.jpg) — fjord road alignment and steep mountain relationship.
- BLR-NO-P06 [Bergsbotn from Moltebærhagen](https://commons.wikimedia.org/wiki/File:Bergsbotn_seen_from_Molteb%C3%A6rhagen_at_Norwegian_County_Road_862.jpg) — coastline and village context.
- BLR-NO-P07 [Bergsbotn from lookout point](https://commons.wikimedia.org/wiki/File:Bergsbotn_seen_from_lookout_point_at_Molteb%C3%A6rhagen_by_Norwegian_County_Road_862.jpg) — alternate viewpoint.

Preserve recognisable fjord shape, relative mountain skyline, road cuttings, shoreline and village position. Add retaining walls and guardrails based on road-level references; do not infer unobserved dimensions from one photograph.

**State (2 January 2027):** the stage `bergsbotn` follows the real Fv862 downhill, one to one: 6.7 km, from 169 m at the lake below the Skaland tunnel past the viewpoint, around the double bend below it, across the river at the head of the fjord, through the settlement and along the north shore, at most 9% steep. Centreline, heights, rock, shoreline, 14 km of skyline, 28 buildings, the density and height of the woods and the line of the viewpoint come from Kartverket's 1 m height models through [`survey_bergsbotn.py`](../../../arctic-factory/sources/survey_bergsbotn.py). Only two bends turn back; the rest sweeps. BLR-NO-P05 to P07 could not be opened (Wikimedia refused the downloads); five photographs on the pages of the [Norwegian Scenic Routes for Senja](https://www.nasjonaleturistveger.no/en/routes/senja/) were looked at instead, none kept. Compared by eye with the one from the viewpoint in winter, the outline of the peaks, the shape of the bay and the way of the road agree; the mirror of the mountains in the calm fjord and snow on the branches are missing. What is not real is listed in the [README of the game](../README.md#the-stages).

### 04 — Trollstigen

- BLR-NO-P08 [Trollstigen eleven hairpin bends](https://commons.wikimedia.org/wiki/File:%22Eine_beeindruckende_Passstra%C3%9Fe%22_10.jpg) — CC BY-SA 4.0, complete switchback pattern.
- BLR-NO-P09 [Trollstigen road](https://commons.wikimedia.org/wiki/File:Trollstigen_road.jpg) — road geometry and valley context.
- BLR-NO-P10 [Stigfossen waterfall and bridge](https://commons.wikimedia.org/wiki/File:Trollstigen_Stigfossen.JPG) — water crossing, stonework and waterfall.
- BLR-NO-P11 [Stigfossbrua](https://commons.wikimedia.org/wiki/File:Trollstigen%3B_Wasserfall_%26_Br%C3%BCcke_Norwegen.JPG) — Hesse1309; CC BY-SA 3.0 option; secondary bridge view.
- BLR-NO-G03 [Official Trollstigen gallery](https://www.nasjonaleturistveger.no/en/routes/geiranger--trollstigen/trollstigen/) — authoritative landscape and infrastructure reference.

The eleven-hairpin plan, Stigfossen watercourse and bridge are non-negotiable identity features. Extract road centreline and elevations from geodata, match rock faces and skyline to photos, and generate physically plausible waterfall spray. Preserve the existing short fictional Trollstigen course rather than overwriting it.

**State (2 January 2027):** the stage `trollstigen-rv63` follows the real road, one to one, beside the invented one. Centreline, heights, rock face, river, bridge line and skyline come from Kartverket's 1 m height models through [`survey_trollstigen.py`](../../../arctic-factory/sources/survey_trollstigen.py): 5.7 km, from 189 to 655 m over the sea, eleven hairpins, at most 16% steep. It starts on the floor of the valley and ends about 400 m after the eleventh bend, before the plateau. BLR-NO-P08 to P11 still could not be opened (Wikimedia refused the downloads). Bridge, barriers and waterfall were compared instead with "Stigefossen" and three views from above in the [gallery of the Norwegian Scenic Routes](https://www.nasjonaleturistveger.no/en/routes/geiranger--trollstigen), four photographs of [European Waterfalls](https://www.europeanwaterfalls.com/?p=4573) and one of [Photo12](https://www.photo12.com/en/image/brk21b37_449). They showed a flat arch of squared stone with an iron railing and pale pillars, not a stone parapet; upright blocks of rock and low walls of concrete, not walls of stone; dashes at both edges and no line in the middle; and a waterfall of several leaps that begins at the edge of the plateau, where the game had only its last 43 m. All four were corrected. The rock is greyer and the land greener in the photographs, which are all from summer or autumn. What is not real is listed in the [README of the game](../README.md#the-stages).

### 05 — Gamle Strynefjellsvegen

- BLR-NO-P12 [Historic road photograph](https://commons.wikimedia.org/wiki/File:P1000162Gamle_Strynefjellsvegen.JPG) — G.Lanting; verify licence on source.
- BLR-NO-P13 [Hellstuguvatnet and Raudeggi landscape](https://commons.wikimedia.org/wiki/File:P1000154Gamle_Strynefjellsvegen.JPG) — G.Lanting; glacial lake and mountain silhouette.
- BLR-NO-P14 [Snow-cut Rv258](https://commons.wikimedia.org/wiki/File:In_den_Schnee_gefr%C3%A4ster_Rv258,_Gamle_Strynefjellsvegen.JPG) — JøMa, CC BY-SA 4.0; camera position 61.955717, 7.356547; snow variant.
- BLR-NO-G04 [Official Gamle Strynefjellsvegen gallery](https://www.nasjonaleturistveger.no/en/routes/gamle-strynefjellsvegen/) — historical gravel, Vassvendtjønnin, Videfossen and Øvstefoss.

Preserve the traditional narrow gravel road, dry-stone features, irregular stone bollards, glacial-lake profiles and rocky terrain. Avoid modern motorway widths or generic alpine scenery.

**State (2 January 2027):** the stage `strynefjellsvegen` follows the real Fv258, one to one, along the lakes Vassvendtjønnin: 4.8 km, 1,117 to 1,139 m over the sea, at most 4% steep. The line, the gravel and five rows of guard stones come from the road register of Statens vegvesen; heights, lakes, boulders and skyline from Kartverket's 1 m height models, through [`survey_strynefjellsvegen.py`](../../../arctic-factory/sources/survey_strynefjellsvegen.py). Loose gravel is a surface of its own in the rules. Compared by eye with five photographs of BLR-NO-G04 and with BLR-NO-P14 (none kept); Wikimedia refused P12 and P13. It shows early summer with the last snow, not the snow walls of P14. Videfossen, Øvstefoss and the descent to the west lie outside the stage. What is not real is listed in the [README of the game](../README.md#the-stages).

### 06 — Sognefjellet / Aurlandsfjellet

- BLR-NO-P15 [Fv55 at Sognefjellet, June 2013](https://commons.wikimedia.org/wiki/File:Fv55_road_at_Sognefjellet,_2013_June.jpg) — source describes a snow wall slightly under four metres; use as a snow-cut scale reference, not a constant wall height.
- BLR-NO-P16 [Sognefjellsvegen](https://commons.wikimedia.org/wiki/File:Sognefjellsvegen_(01).jpg) — CC BY-SA 4.0, mountain-road context.
- BLR-NO-P17 [Aurlandsfjellet in summer](https://commons.wikimedia.org/wiki/File:Aurlandsfjellet-snow-tunliweb.no.jpg) — road/snow contrast; verify author and precise licence on file page.
- BLR-NO-G05 [Official Sognefjellet gallery](https://www.nasjonaleturistveger.no/en/routes/sognefjellet/) — pass and descent context.

Reconstruct the road cut, compacted snow banks, irregular plough faces, meltwater, patches of ice and alpine skyline. Avoid a uniformly frozen road in a summer variant. Snow banks and collision boundaries must agree.

**State (2 January 2027):** the stage `sognefjellet` follows the real Fv55, one to one, from west of Prestesteinsvatnet to just past Sognefjellshytta: 6.7 km, from 1370 to 1420 m over the sea, at most 12% steep. Centreline, heights, land, skyline and the lodge come from Kartverket's height models through [`survey_sognefjellet.py`](../../../arctic-factory/sources/survey_sognefjellet.py). Compared by eye with BLR-NO-P15 and with the pictures of BLR-NO-G05, above all one of May 2016 from nearly the same place as P15 (looked at only, none kept): walls, road, land and peaks. P16 and P17 were not opened. Where the walls stand and how high they are is invented; what else is not real is listed in the [README of the game](../README.md#the-stages). Aurlandsfjellet is not built.

### 07 — Geiranger

- BLR-NO-P18 [Geirangerfjorden panorama from Ørnevegen](https://commons.wikimedia.org/wiki/File:Geirangerfjorden_panorama.jpg) — fjord shape, Geiranger settlement and Seven Sisters; verify author/licence.
- BLR-NO-P19 [Geirangerfjord from Ørnesvingen](https://commons.wikimedia.org/wiki/File:Geirangerfjord_viewed_from_%C3%98rnesvingen.jpg) — viewpoint and mountain relationship.
- BLR-NO-P20 [Geirangerfjorden from Ørnesvingen, August 2008](https://commons.wikimedia.org/wiki/File:Geirangerfjorden_from_%C3%98rnesvingen.jpg) — Ximonic; alternative viewpoint, verify licence.
- BLR-NO-G06 [Official Geiranger–Trollstigen gallery](https://www.nasjonaleturistveger.no/en/routes/geiranger--trollstigen) — Ørnesvingen, Flydalsjuvet and route context.

Use Ørnevegen's authentic road geometry, fjord vista and visible settlement as the finish sequence. Put the finish gate on a credible road section, not in the protected viewpoint or water. The composite is fictional, not a claim that the Trollstigen and Geiranger sectors are adjacent.

**State (2 January 2027):** the stage `ornevegen` follows the real road downhill, one to one. Centreline, heights, rock, gorge, shoreline, skyline, the lines of the waterfalls and the places of 98 houses in Geiranger come from Kartverket's 1 m height models through [`survey_ornevegen.py`](../../../arctic-factory/sources/survey_ornevegen.py): 6.5 km, from 592 to 4 m over the sea, eleven hairpins, at most 12% steep. It starts above Ørnesvingen and finishes on the road beside the shore south of Grande. The mountains behind, to 13 km, the cliff of the Seven Sisters and 25 houses at Grande come from the same models through [`survey_geirangerfjord.py`](../../../arctic-factory/sources/survey_geirangerfjord.py). BLR-NO-P18 to P20 could not be opened (Wikimedia refused the downloads); four pictures on the site of BLR-NO-G06 and seven on fjordtours.com and fjords.com were looked at, none kept. What is not real is listed in the [README of the game](../README.md#the-stages).

### Wanted as well — a tunnel with a roundabout inside it (Hardanger)

The owner sent two pictures on 1 January 2027, called "the roundabout in the Vallavik tunnel" and "Kinsarvik tunnel", to look at only; neither is kept here. The roundabout lies **inside the mountain**: one drives in through a tunnel, around it, and out through another tunnel. Built on 1 January 2027 as a stage of its own, Vallavik, with an invented road; it is not part of the Grand Stage yet. What makes it known at once:

- A wide, low cavern of sprayed rock, lit deep blue from all sides, with arches where the tunnels run into it.
- In the middle a thick pillar of rock that widens into the roof like a tree, lit warm white from its foot, with a low wall around it.
- A ring of white lamps that hangs from the roof around the pillar, and a row of lamps along the roof of each tunnel.
- Dark asphalt with a double yellow line, white edges, cross lines before the junction and a row of white triangles where one gives way; raised kerbs, a yellow sign over the road with the directions, a blue arrow at the island.

Since 2 January 2027 raised kerbs run around the island and along the walls, 12 cm high. Where the real tunnels run was still missing then.

**State (2 January 2027):** the real place is a stage of its own, `vallavik-rv13`, one to one; `vallavik` stays as it was. The road register of Statens vegvesen (NVDB) has the lines of the three tunnels, the road around the pillar (radius 16 m), the kerbs, three small islands, the walls of the cavern (18 to 24 m from its middle), the lane lines and the bridge; [`survey_vallavik.py`](../../../arctic-factory/sources/survey_vallavik.py) reads them, and the land from Kartverket's 1 m height model. **Open data does not have** how high the cavern is, how thick the pillar is and how the ring of lamps hangs. Those were read off one photograph on dangerousroads.org, looked at and not kept, with the measured island as the scale: roof about 10 m, pillar about 7 m thick at its foot, ring about 24 m across and 6 m up.

The tunnel ends at a hanging bridge, as the real one does at the Hardanger Bridge. Pictures it was compared with on 2 January 2027, to look at only, none kept here:

- [Tunnel portal to the Vallavik tunnel](https://commons.wikimedia.org/wiki/File:Hardanger_bridge_tunnel_portal_to_Vallaviktunnel.jpg) — CC BY-SA 4.0. The high, narrow portal beside the foot of the tower; railing of white pipes; a path behind it on one side; white bars under a blue-green hand rail.
- [Northern shore](https://commons.wikimedia.org/wiki/File:Hardangerbrua_northern_shore.jpg) — CC BY-SA 4.0. The tower with its three beams, the two horns cut at a slant, the cables behind the tower that run into the mountain without ropes, and the lamps.
- [DSC 5750](https://commons.wikimedia.org/wiki/File:Hardangerbrua_DSC_5750.jpg) — CC BY-SA 2.0, and [47000](https://commons.wikimedia.org/wiki/File:Hardangerbrua_47000.jpg) — CC BY-SA 3.0. The whole line, and the edge of the deck: a salmon slope over a dark underside.

| | Hardanger Bridge | Vallavik |
|---|---|---|
| Between the towers | 1310 m of 1380 m ([Wikipedia](https://en.wikipedia.org/wiki/Hardanger_Bridge)) | about 417 m of 440 m |
| Towers | about 200 m over the fjord, three beams of concrete ([Norconsult](https://norconsult.com/projects/hardanger-bridge/)) | about 90 m, the same shape |
| Between the cables | 14.5 m ([Norconsult](https://norconsult.com/projects/hardanger-bridge/)) | 14.5 m |
| Width | 20 m | 18.4 m |
| Free height | 55 m | about 35 m |

So width and road are in real size, and length and towers a third to a half of it. Read from the pictures or guessed: the depth of the box (3.2 m), the places of the beams, the colours, and the distances of ropes (10 m here, more on the real bridge) and lamps (30 m). The portal is 14 m high here; the text at the picture of the northern shore gives 23 m.

## Data acquisition and rights

- Start from [Norwegian Scenic Routes](https://www.nasjonaleturistveger.no/en/routes/) GPX downloads for candidate alignment; use [OpenStreetMap](https://www.openstreetmap.org/) for road topology, buildings and bridges subject to [ODbL attribution/obligations](https://www.openstreetmap.org/copyright). Check route and dataset terms before extraction or redistribution.
- Investigate [Kartverket](https://www.kartverket.no/) and [Høydedata](https://hoydedata.no/) for authoritative terrain, [Geonorge](https://www.geonorge.no/) for dataset metadata and applicable licence. These are candidate sources, not datasets acquired or cleared by this document.
- Record each downloaded original's reference ID, exact source URL and revision, creator, licence version, access date, original filename, dimensions, SHA-256, attribution text, changes, intended usage and any restrictions in existing factory provenance manifests. Store large originals in shared project files under repository rules, not Git.
- Wikimedia Commons licences are per file. A link is not a licence clearance. Use source photographs as visual references; do not ship photos, derived textures, panoramas or photogrammetry outputs without verifying the applicable rights and obligations. Keep third-party rights separate from repository software licensing.
- The [official image bank](https://www.nasjonaleturistveger.no/en/press/image-bank/) limits its free use to specified editorial/web contexts mentioning the routes. Link for reference; no assumption that game redistribution, texture extraction or training is permitted.
- Use no paid services and no generated images as substitutes for documentary photographs.

## Implementation handoff

1. Arctic Factory owns geodata ingestion, projection, terrain tiles, reference-based landmarks, road corridor geometry, bridges, tunnels, rocks, buildings and seasonal material recipes. Reuse its existing manifests and content pipeline, not a second factory.
2. Build each landmark as a local coherent geographical patch. Use a suitable local metric projection and record transforms; preserve relative elevations, heading, handedness, curvature and silhouette. Compose patches with explicit synthetic transition corridors and a continuous road centreline; avoid abrupt scale changes, discontinuities and impossible grades. Label composite versus real source geometry in metadata.
3. Arctic Engine owns terrain streaming, shared materials, water and visual rendering; use Three.js WebGPU/TSL and truthful backend evidence. Headless CPU-only generation and software WebGPU captures must work without physical GPU or paid services.
4. Bear Left Rally owns course data, pace notes, timing, road surfaces, collision, car physics and gameplay. Extend the existing development-content guard for new content, preserve the pure 60 Hz simulation, and ensure the automated driver completes each stage. Do not import another game's code. Keep render and collision derived from compatible geometry.
5. Produce original, full-resolution DEV screenshots from the bonnet/chase cameras and matched reference viewpoints for each of the seven sectors. Include at least one road-level approach, one landmark framing and one overview per sector. Capture both sides of transition corridors and drive the entire stage. Record exact revision, camera, environment, seed, actual backend and image hashes; reuse existing capture/evidence pipeline. REF capture allowlist currently lacks Bear Left Rally (root AGENTS.md); extend via existing trusted path if required. Software rendering validates appearance, not physical GPU frame rate.
6. Compare silhouettes, bridge profile, relative landmark positions, road widths, switchback topology, elevation, material appearance and shoreline against original photographs and geodata. Conduct a blind recognition check: show gameplay screenshots without place labels to reviewers familiar with Norway; record recognition and concrete discrepancies. Do not claim recognition until tested. Iterate in DEV; TST/PRD follow repository policy without holding up development.

## Definition of a successful candidate

- All seven sectors are continuously traversable, and recognisable landmarks are distinguishable from generic procedural scenery.
- Real reference locations are accurately credited, while fictional connections are clearly identified.
- Existing stages remain intact; automated full-stage driving and gameplay checks pass.
- The new landscape integrates via the existing DEV content route; capture actual software WebGPU frames, no silent fallback.
- Original screenshots and photo references are accessible for comparison; known deviations, source/licence gaps and performance gaps are recorded.
- No production acceptance, public release, asset redistribution or physical-GPU performance is implied.

This is a documentation-only proposal. Survey geometry, rights verification, asset production, runtime integration and recognition testing remain implementation tasks.
