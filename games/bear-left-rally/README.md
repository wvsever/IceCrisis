# Bear Left Rally

Alone against the clock over snow, ice, bare asphalt and loose gravel, on a frozen fjord and on thirteen stages in Norway, with a co-driver who reads the notes. The sixth 3D game, in development; no release is planned. The owner chose the name on 1 January 2027 from the [screening](docs/naming.md). The trademark registers and the stores themselves still have to be searched before any public use.

```
npm ci
npm run dev                     # plays in the browser at the address it prints
npm run build && npm run preview
DEVELOPMENT_CONTENT=<folder> npm run build:development    # with land of the Arctic Factory, into dist-development/
```

[How to make the folder with the landscape](../../arctic-factory/docs/lifecycle.md#use-in-development-builds-of-the-games); this game uses `AF-LANDSCAPE-002` on Frozen Fjord. Without it a stage stands between the mountains of the engine, and its bridges are made in code.

| | Keys | Gamepad |
|---|---|---|
| Gas, brake and reverse | W, S or arrows | Triggers |
| Steer | A, D or arrows | Left stick |
| Handbrake | Space | A |
| Back on the road, for 5 seconds (2 or 10 at the other [levels](#difficulty)) | R | Y |
| Camera behind or on the bonnet | C | X |
| Start again at once | Backspace | Back |
| Pause | Esc | |

## On a phone

Held on its side, with Gas, Brake, Hand (handbrake), Reset (back on the road), View and Pause on the screen. There are two ways to steer, chosen in the menu:

- **Thumb**: slide sideways on the pad at the left, from wherever the thumb comes down. This always works and is the first choice.
- **Motion**: turn the phone like a wheel. An iPhone asks for permission, and only a page with https may ask. The first 3° do nothing and 45° is full lock; the slider changes that from 20° to 70°. Straight ahead is how the phone is held when the run starts or goes on, so a pause sets it again. What the sensor says stays on the phone.

The run stands still while the phone is upright, and for 1.5 s after a pause. It pauses when the page is hidden or the sensor falls silent, and then no pedal stays down. Steering by phone is in `src/tilt.ts` (pure), `src/motion.ts` and `src/touch.ts`.

**How fast is it here?** in the menu has a box, *Show it while driving* (or `?diagnostics` in the address): pictures a second, size and sharpness, which backend really draws, what steers, and the build. After a few minutes of driving the same place in the menu says minute by minute how fast it was, so that one sees whether a warm phone slows down, and *Copy* takes it along. A phone that takes the graphics card away in the background opens the stage again with WebGPU.

This was tried in an emulated phone in Chromium only. On a real iPhone or Android phone nothing has been tried yet: not the permission, how the steering feels, nor the speed. The [plan](docs/mobile-development.md) has what is next. [The private test site](docs/deployment.md) says how `main` gets to a phone and what the owner sets up once.

## Difficulty

Chosen in the menu, for every stage. Each level keeps its own best time, medals and ghost. Another level ends a run that is going on.

| | Beginner | Intermediate | Expert |
|---|---|---|---|
| Hold of the tyres | 15% more | as it is | as it is |
| Help with steering and braking, for keys and thumbs | more, can be switched off | some, can be switched off | none |
| The car steers into a slide by itself | 55% | 55% | 25% |
| Back on the road | 2 seconds | 5 seconds | 10 seconds |
| What a blow breaks | 30%, all mended when put back | all, half mended | 160%, nothing mended |
| Times for gold, silver, bronze | 5, 8 and 25% longer | the table below | 3, 4 and 5% shorter |

Intermediate is the game from before there were levels, with its rules, times and ghosts, and is what a new player gets. The brake key lets go of wheels that lock at every level. The numbers are in `src/sim/levels.ts`; [how they were chosen](docs/feel.md#the-levels). `?level=expert` in the address opens one.

## The stages

| Stage | Road | What it is | Gold, silver, bronze |
|---|---|---|---|
| Frozen Fjord | 5.1 km | Ploughed snow, bare ice, crests and sharp bends on the sea ice | 4:13, 4:24, 4:45 |
| Hardangervidda | 4.4 km | The high plateau: fast, long bends, six jumps, cabins and cairns with a red T | 2:43, 2:50, 3:03 |
| Trollstigen | 4.5 km | From the fjord up to the pass, about 85 m higher: slow bends one above another, through the last birches | 3:50, 4:00, 4:18 |
| Finnskogen | 4.2 km | Forest of spruce, with some pine and birch, and polished ice on almost half of the road | 3:39, 3:49, 4:07 |
| Lofoten | 3.7 km | Around an island under its own peak: short bends from cove to cove, red cabins, racks of drying cod | 3:09, 3:19, 3:34 |
| Gudbrandsdalen | 4.0 km | From the high farms down to the floor of the valley: fast, wooded, three jumps | 2:47, 2:55, 3:09 |
| Mjøsa | 3.8 km | On a frozen lake between wooded shores: bare ice nearly all the way | 2:50, 2:59, 3:14 |
| Atlantic Road | 3.2 km | The real road near Storseisundet: bare asphalt from island to island at full speed, over four bridges, the highest 28 m over the sea, with gusts of side wind | 1:44, 1:49, 1:58 |
| Trollstigen Rv63 | 5.7 km | The real road: bare asphalt up eleven hairpins, 466 m higher, between guard stones and low walls of concrete, and over the bridge in front of the waterfall Stigfossen | 5:16, 5:32, 6:00 |
| Vallavik | 2.9 km | Bare asphalt along the fjord and 680 m through the mountain, around the lit pillar of a roundabout in a blue cavern, and out onto a hanging bridge 35 m over the water | 1:55, 2:01, 2:10 |
| Vallavik Rv13 | 3.7 km | The real place: bare asphalt along the Hardangerfjord, 1.3 km through the mountain, around the lit pillar in the blue cavern, and over the whole Hardanger Bridge, 1,380 m long | 1:41, 1:44, 1:52 |
| Hamnøy | 5.3 km | The real E10 in Lofoten: bare asphalt from island to island over calm water, over four bridges, past red cabins on posts and racks of cod, under the peaks of Reine | 3:33, 3:44, 4:03 |
| Ørnevegen | 6.5 km | The real Eagle Road: past the viewpoint at Ørnesvingen and down eleven hairpins of bare asphalt, 588 m lower, to the shore of the Geirangerfjord | 5:32, 5:50, 6:18 |
| Bergsbotn | 6.7 km | The real Fv862 on Senja: bare asphalt from a lake in the mountains down past the viewpoint in two wide bends, around the head of the Bergsfjord and fast along its shore, 164 m lower | 3:50, 4:01, 4:19 |
| Sognefjellet | 6.7 km | The real Fv55 over the top of the pass: bare, here and there wet asphalt between walls of ploughed snow up to 3.8 m high, past a frozen lake, with Smørstabbtindane ahead | 3:23, 3:32, 3:48 |
| Gamle Strynefjellsvegen | 4.8 km | The real old road over the mountain in early summer, 1,117 to 1,139 m over the sea: narrow, of loose gravel, between rows of guard stones and along lakes | 3:51, 4:02, 4:20 |

Atlantic Road, Trollstigen Rv63, Vallavik Rv13, Hamnøy, Ørnevegen, Bergsbotn, Sognefjellet and Gamle Strynefjellsvegen are the only real ones. The others after the first have the character of the places in Norway whose names they carry. Their roads are invented and much shorter and lower than the land there; no map was used.

Atlantic Road is real. Its line, its heights, the islands and the places of its bridges come from height data of Kartverket (© Kartverket, CC BY 4.0, changed), which the [Arctic Factory](../../arctic-factory/docs/norwegian-roads.md) measured out. It is the second sector of the planned [Norwegian Grand Stage](docs/norwegian-grand-stage-references.md). Since 2 January 2027 the other islands around it, the mountains of Averøya and the mainland up to 15 km away, and 418 trees and bushes come from the same data. So do the houses, which stand where the register of buildings of Kartverket has them, with their size, the way of their ridge and their height: those beside the road, the fishing village on Håholmen and the farms beyond. It is an afternoon late in the winter: brown heath, pale grass and smooth rock, snow on the mountains, and the sun in the south-west. No snow lies on its asphalt (owner, 1 January 2027). Not real are:
- the colours, doors and windows of the houses. They follow the kind of building in the register and photographs of the coast there: homes white, sheds and boathouses red. The café on Eldhusøya is a plain house in the grey of its steel, not its real curved shape. Buildings without a clear roof in the height data are missing;
- where heath, grass, bare rock and the patches of old snow lie, which kinds the trees are, the bushes and the blocks on the banks of the road, which a car drives through, and the larger rocks that stop it;
- the shapes of the bridges, and how deep the sea is. Car parks, footbridges and paths are left out.

A bridge has railings that stop a car, and who comes nearer than 6 m to one from the ice is put back on the road.

On Atlantic Road a wind from the sea pushes the car: 7 m/s between the gusts and 20 m/s in them, high on the bridges, and as little as a tenth of that behind land. A strong gust moves a car at 72 km/h that nobody steers about 1 m aside in 1.5 seconds, and takes less than a third of what the tyres hold at 150 km/h. The gusts travel in from the sea and can be seen and heard coming: dark water that breaks, torn spray, now and then loose snow off a patch beside the road, a howl, and the windsocks on the bridges. They are the same in every run, so they can be learned, and a ghost meets the same ones. Strength, gusts and windsocks are invented. Ghosts from before the wind are dropped; best times are kept.

Trollstigen Rv63 is real too, one to one: the line of the road and its heights from the floor of the valley to above the eleventh bend, the land, the river, the place and the length of the bridge, and 7 km of mountains around, from height data of Kartverket (© Kartverket, CC BY 4.0, changed). So is the way the water takes from the edge of the plateau, about 250 m above the bridge. Where guard stones, walls of concrete and the railing of the bridge stand comes from the road register of Statens vegvesen (NLOD, changed), as does the span of its arch, 19 m. Bridge, stones, walls, railing, the dashes at the edges of the asphalt and the waterfall were compared with nine photographs. The older Trollstigen beside it is invented and stays, as the [plan](docs/norwegian-grand-stage-references.md#04--trollstigen) asks. Not real are:
- the width: 8.4 m of asphalt on ground of 10 m, where the real road is so narrow that cars wait for each other. A hairpin goes around the outside of the real one, with about 9 m from its middle to the middle of the road;
- the season and the light: in winter the real road is closed under deep snow. Here the asphalt is bare, the waterfall runs, and the sun stands in the north-north-west, because from the south it does not reach this wall;
- the bridge is almost twice as wide as the real one, which has 4.3 m. How far its arch rises and how its blocks are laid was read from photographs by eye;
- guard stones also stand where the land drops away and the register has nothing, so that nobody drives off there. Where each single stone stands, and its shape, is made up, as are the walls without mortar under them, and the railing goes on for 24 m beside the road where the register has nothing there;
- how much water falls, the threads in it and the blocks that part it;
- where each tree stands and which kind it is, the loose rocks, and all relief finer than 5 m. Old road, buildings and the platforms at the top are left out.

Vallavik Rv13 is real, one to one, where open data has it: the line of Fv572 along the fjord, of the tunnel and of Rv13, the ring of road with its island of 24 m, the kerbs, the small islands and the walls of the cavern, the line, length and main span of the Hardanger Bridge and the height of road and deck, from the road register of Statens vegvesen (NVDB, NLOD, changed); the land, the fjord and about 12 by 11.5 km of mountains, from height data of Kartverket (© Kartverket, CC BY 4.0, changed). The old stage Vallavik stays as it was, with its invented road. Not real are:

- The height of the cavern (10 m), the pillar and the ring of lamps. No open data has them. They were read off one photograph, with the measured island of 24 m as the scale, and can be wrong by a metre or more. The colour of the light and the shape of the rock follow pictures.
- The tunnels away from the cavern all have one width, and the rough rock is invented. The roof rises over the last 100 m to the portal, 23 m high, as the builder described it; its shape is a guess.
- The register's heights jump by up to nine metres over 380 m of the old tunnel. There the road goes evenly. Around the pillar the floor is level.
- The tunnel to Granvin, seven kilometres in reality, is closed behind a barrier, and the road ends at a closed mouth on the south side.
- The ferries stopped when the bridge was opened in 2013. Here they still sail.
- The houses at Bruravik, the old quay and the toll station are missing. Trees and rocks stand where the game puts them, and the snow is invented.

Hamnøy is real, one to one: E10 from the houses north of Hamnøy over Toppøya, Olenilsøya, Sakrisøya and Andøya to the junction at Reine, its heights, the shores, the place and length of the bridges, and about 8.5 km of peaks around, from height data of Kartverket (© Kartverket, CC BY 4.0, changed). About 350 houses stand where that data shows them, with their size, the way of their ridge and their height; so do the fields of racks and the trees near the road, 27 quays with their outline and height, and five narrow bridges and jetties for people on foot. The calm water mirrors what stands around it. Not real are:
- what the quays are built of, and that a few planks run along the halls that end at the water, where the survey cannot see the quay under them. Some small quays and jetties are missing;
- what the houses look like: colours, doors, windows, decks and posts. Some real houses are missing, as they were found by a rule in the height data and not taken from a register. Those few that reach closer to the road than a fast car needs are moved back by some metres at most;
- the width of the road, as on the other real stages; the long bridges are narrower in reality, and only their line, height and the place of their piers fit;
- the boats, which kinds the trees are, the loose rocks, the depth of the sea, and all relief finer than 5 m. The houses and the peaks were compared with four photographs of the Norwegian Scenic Routes, and the harbour with its quays and its water with two of them.

Ørnevegen is real in the same way, one to one and downhill: the line of Fv63 and its heights from above Ørnesvingen to the shore, its eleven bends, the land with its gorge, the shoreline, the mountains around the Geirangerfjord to 13 km away, the cliff of the Seven Sisters, where the waterfalls come down, and the place, size and height of 98 houses in Geiranger and 25 at Grande (© Kartverket, CC BY 4.0, changed). It is sector 07 of the [plan](docs/norwegian-grand-stage-references.md#07--geiranger). Not real are:
- the width, the way around the hairpins and the walls of stone, as on Trollstigen Rv63;
- the small bridge Grandebrua: here the road crosses the river on a bank, with the water in a pipe below;
- the season and the light: bare asphalt between snow, and a low sun in the south that looks down the fjord;
- how deep the fjord is, and the ferry on it. No such line sails there;
- five of the threads of the Seven Sisters. Where the two streams come over the edge was measured; the others begin beside them, as photographs show. Also how much water runs, and how the houses look: their colours, roofs and windows are made up. Some houses are missing, and some cabins and the caravans at Grande;
- the platforms at Ørnesvingen: they stand on the measured edge and follow photographs of the real ones in a simpler shape, without the pool and the water that falls from it. Nobody can drive there;
- where each tree stands and which kind it is, the loose rocks, and all relief finer than 5 m.

Bergsbotn is real in the same way, one to one and downhill: the line of Fv862 and its heights from the lake below the Skaland tunnel to the foot of the rock on the north shore, the land, the rock faces and the shoreline, about 14 km of mountains on every side and with them the skyline over the fjord, 28 buildings with their size and height, how densely and how high the woods stand, and the line and the height of the viewpoint (© Kartverket, CC BY 4.0, changed). It is sector 03 of the [plan](docs/norwegian-grand-stage-references.md#03--senja). It is driven downhill because the fjord and its peaks then lie ahead nearly all the way, and because it ends fast by the water. Not real are:
- the width, and the steel rails: they stand wherever the land drops away, not where the real ones do;
- three short bridges: the road crosses those rivers on banks, and of the rivers only the one at the head of the fjord is drawn;
- the lamps: photographs show a row of them along this shore, but where each one stands is made up;
- the look of the viewpoint, which follows photographs of the Norwegian Scenic Routes in a simpler shape: planks, rusted steel, wire mesh and a bench like a wave. The parking place beside it is left out, and nobody can drive there;
- the colours, roofs and windows of the houses, some of which are missing, and the boats, pontoons and fish cages, which are left out;
- which tree stands where and of which kind, the loose rocks, the depth of the fjord, the season and the light, and all relief finer than 5 m.

Sognefjellet is real, one to one: the line of Fv55 and its heights from west of Prestesteinsvatnet to just past the lodge Sognefjellshytta, the land beside it, about 13 km of mountains around with Smørstabbtindane in finer detail, and the place, size and height of the lodge (© Kartverket, CC BY 4.0, changed). It is sector 06 of the [plan](docs/norwegian-grand-stage-references.md#06--sognefjellet--aurlandsfjellet). The season is May, when the road has just been ploughed open. Not real are:
- where the walls of snow stand and how high they are. Photographs show them up to nearly four metres; here they are higher where the land beside the road is higher, with gaps where it drops away. None stands at the gates and before the lodge;
- where snow has gone from the land: brown heath lies open on humps and steep ground, by a rule;
- the width of the road, as on the other real stages. Like the real one it has only short dashes at its edges and no line in the middle;
- where the asphalt is wet. A wheel has about an eighth less hold there;
- how the lodge looks in detail, the loose rocks, the poles, and all relief finer than 8 m. Smaller buildings, lay-bys and side roads are left out.

Gamle Strynefjellsvegen is real, one to one, from east to west: the line of Fv258 along the lakes Vassvendtjønnin and that it is gravel, from the road register of Statens vegvesen (NLOD, changed), and its heights, the land, the lakes with their shores, 689 boulders and 11 km of mountains around from height data of Kartverket (© Kartverket, CC BY 4.0, changed). It is sector 05 of the [plan](docs/norwegian-grand-stage-references.md#05--gamle-strynefjellsvegen). Not real are:
- the width: 5.8 m of gravel, where the register has 4.3 m on average;
- about two thirds of the guard stones. The register has five rows here, 434 m in all. More stand where the land falls more than 2 m beside the road, because photographs show rows that the register does not have. Where each stone stands, and its shape, is made up, as are the walls of loose stone under them;
- how the gravel holds, and where it lies loose: firm in two lines of wheels, loose between them, at the edges and here and there all over. Nobody measured it;
- where the last snow lies, which colours the heath has, and where each bush and small stone is; how deep the lakes are, and all relief finer than 6 m.

The best run and its ghost are kept for each stage. `?stage=trollstigen` in the address opens one.

A new stage is one entry in `src/sim/courses.ts`: the points of its road, its rises, its ice, its medals and, on land, its hills. `tests/courses.test.ts` then checks it by itself. A real road also has `tar.credit`, its measured heights and its bridges.

## The game

- Three seconds of countdown, two splits, a finish. The best run is kept in the browser, and each split says how far you are from it.
- The best run also drives along as a ghost, and the clock says how far it is ahead or behind. After the finish you can watch your run from beside the road.
- Three medals on each stage. The car's own driver can win each of them without touching anything; whether they suit people is not known.
- A car more than 30 m from the road (15 m on Trollstigen Rv63, Ørnevegen and Bergsbotn, where it would fall down the slope or onto the road below), or one that lies on its side or roof, is put back, which also costs 5 seconds, or 2 or 10 at the other levels.
- Heaps of pressed-up ice stand behind the sharp bends, on the inside of some and along the road. On land there are rocks instead, and trees, cabins, cairns and racks of cod, and on Mjøsa heaps of ice again. All of them and the gates stop a car. Poles, signs and banners fall over and stay down for that run.
- A hard blow to the nose costs power, up to 60% of it, and bends the steering, so the car pulls to one side. That lasts until the finish. A blow from the side or behind leaves only marks in the numbers; the car does not look damaged yet.
- The car can roll over, and trips when it slides sideways into ice.
- The notes come as cards with an arrow, and aloud. Only a voice that is on the computer itself is used, as others send the words to a server. Numbers go from 1, slowest, to 6, nearly flat out; HP is a hairpin.
- Day, evening, dusk or night. At dusk and at night the lamps of the car are on.

## How it is made

| Part | Where |
|---|---|
| The car, the road, the notes, the heights | Engine: [`sim/`](../../arctic-engine/sim/README.md) |
| Snow with tracks, sky, powder, last pass, landscape | Engine: `land/`, `sky/`, `effects/`, `picture/` |
| The stages as data | `src/sim/courses.ts` |
| The measured road, its islands and its bridges | `src/sim/atlantic.ts`, `src/sim/atlantic-road.json`; `src/view/bridges.ts` draws them |
| The islands, mountains, houses and trees around it | `src/sim/atlantic.ts`, `src/sim/atlantic-surroundings.json`; `src/view/peaks.ts`, `village.ts` and `scrub` in `strynefjell.ts` draw them, and the engine the heath of the coast (`coast` in `land/snow-land.ts`) |
| The real Trollstigen: road, land, river, mountains | `src/sim/trollstigen.ts`, `src/sim/trollstigen.json`, read by `src/sim/survey.ts`; drawn by `src/view/stone.ts` (arch and walls), `waterfall.ts` and `peaks.ts` |
| The real tunnels at Vallavik and the Hardanger Bridge | `src/sim/vallavik-rv13.ts`, `src/sim/vallavik-rv13.json`; `src/sim/cavern.ts` says which numbers a cavern has, and `src/view/tunnel.ts` draws both |
| The real E10 at Hamnøy: road, land, sea, houses, racks, trees, peaks | `src/sim/hamnoy.ts`, `src/sim/hamnoy.json`; `src/view/village.ts` draws the houses, those close to the road with `built/houses.ts` of the engine, and `src/view/quays.ts` the quays, footbridges and the boats at them |
| The real Ørnevegen: road, land, shore, river, mountains, waterfalls, houses | `src/sim/ornevegen.ts`, `src/sim/ornevegen.json`, `src/sim/geirangerfjord.json`, read by `src/sim/survey.ts`; drawn by the same files, and `src/view/geiranger.ts` (waterfalls far off, the village, the viewpoint) |
| The real Fv862 at Bergsbotn: road, land, shore, mountains near and far, houses, woods, viewpoint | `src/sim/bergsbotn.ts`, `src/sim/bergsbotn.json`, read by `src/sim/survey.ts` and `found.ts`; drawn by the same files, and `src/view/belvedere.ts` (the viewpoint), `lamps.ts` and `bridges.ts` (the rails) |
| The real Gamle Strynefjellsvegen: road, land, lakes, guard stones, boulders, mountains | `src/sim/strynefjellsvegen.ts`, `src/sim/strynefjellsvegen.json`; `src/view/strynefjell.ts` draws the gravel, the stones and walls, the bushes and the lakes |
| Gravel: what it holds and where it lies loose, for the tyres, the picture, the dust and the sound | `src/sim/gravel.ts` |
| The land of a stage and what a wheel stands on | `src/sim/stage.ts` |
| Where trees, cabins, cairns and racks stand, and how the last three look | `src/sim/scenery.ts`, `src/view/norway.ts` |
| How the trees look: which kind stands where, their branches, and their pictures from afar | `src/view/trees.ts`, `tree-shapes.ts`, `tree-pictures.ts` |
| The real Sognefjellet: road, land, mountains, lodge, and where the snow is gone | `src/sim/sognefjellet.ts`, `src/sim/sognefjellet.json`, read by `src/sim/survey.ts`; `src/view/lodge.ts` draws the lodge |
| Walls of ploughed snow and melt water on the road, for the rules and the picture | `src/sim/snow-walls.ts`, `src/view/snow-walls.ts` |
| Countdown, splits, penalties | `src/sim/rally.ts` |
| Beginner, Intermediate and Expert | `src/sim/levels.ts` |
| Side wind: where and when it gusts, and how it pushes the car | `src/sim/wind.ts`; `src/view/windsock.ts` and `src/view/sea.ts` show it |
| What the driver did in each step, for the ghost and the film; a ghost from before a change to the rules is dropped | `src/sim/tape.ts` |
| What stands beside the road, one list for the rules and the picture, and hitting it | `src/sim/solid.ts` |
| A driver for the menu and the checks | `src/sim/driver.ts` |
| The shape of the car and of the bear that drives it, which the [3D Factory](../../3d-factory/README.md) makes: `rally-car`, pinned in `models.ts` | `3d-factory/producer/rally_car.py` |
| Dents, scratches, loose bumpers and broken lamps after a blow: only looks, the rules keep their own account | `src/view/dents.ts` |
| The coat of the driver, drawn from closer than 4.5 m only | `src/view/hair.ts` |
| Its colours, dirt, snow and lamps, the roadside, the world | `src/view/` |

The rules are pure and run at 60 steps a second; the picture goes between two steps. Native WebGPU draws it, and WebGL 2 is the fallback. Everything but the landscape and the car is made in code: there are no picture or sound files.

## How the car has to feel

[The numbers, and the sheet for a test drive](docs/feel.md). `tests/feel.test.ts` holds the car to them.

## Checks

`npm test` also drives every stage, for each of its medals at each level. `node e2e/check.mjs` opens the build in a browser with native WebGPU, and fails when something else draws; `--backend=webgl2` checks the fallback, `--stage=finnskogen` another stage, `--whole` drives to the finish, on all stages when none is named, `--gpu` uses a real graphics card. `node e2e/phone.mjs` opens the build at the sizes of phones with touch: the menu and what is over the road, keyboard and gamepad, thumbs, made-up motion samples, a whole stage with its record, and the pause when the player is called away (`--part=layout`, `drive`, `thumbs`, `motion`, `finish` or `life` for one of them). It is not a phone, and says nothing about Safari or speed. `node e2e/speed.mjs --gpu` lets the car drive itself there and says how long pictures take, and how much of that each part of the scene is.

## Not there yet

- On Frozen Fjord, on a laptop with Intel Arc, at 1920x1080, it draws about 56 pictures a second on the road (1 January 2027, without a window, and about as fast as that goes there). The snowy ground takes the most, 6 to 9 ms of a picture. No person has driven it yet, so how the car feels in the hands is not known. The stages in Norway have only been drawn in software: how fast they are on a graphics card, above all the forest with its 9,300 trees, has still to be measured.
- The landscape in the pictures was built with another Python and NumPy than the factory prescribes, and its clearance check found one drying rack in the village that hangs 1 cm too high. The descriptors passed.
- One car, one player.
- On Atlantic Road the sea is open: swell from the ocean breaks on the rocks, the water behind the islands is calmer, and ferries cross beside the road (`src/view/sea.ts`, `shore.ts`, `ferry.ts`, from the water of the engine). The rules know a flat sea; a car that falls in sinks and is put back after about a second, for the usual five. How deep the sea is was not measured. What it costs on a real graphics card is not measured.
- Vallavik goes through a tunnel (`src/sim/vallavik.ts`, `src/view/tunnel.ts`). It follows two pictures that the owner sent of roundabouts inside tunnels in Hardanger; the road, the mountain and all measures are invented. The land is a grid of heights, so the tunnel is a cut in it with a roof on top. Rock and floor reckon the light of the lamps themselves, as no light of the sky comes in. Kerbs of 12 cm run around the pillar and along the walls; a wheel feels them where they are drawn. The walls and the pillar stop a car, and who goes around the pillar the wrong way is put back. The tunnel ends at a bridge that hangs on cables (`src/view/hanging.ts`), after pictures and measures of the Hardanger Bridge: its towers, cables, road, path, railings and the high portal of the tunnel. Its deck is nearly as wide as the real one, but it is only a third as long and its towers are less than half as high. It hangs over an open fjord without swell on which the ferries sail.
- Vallavik Rv13 was never driven by hand, its sound in the tunnel was not listened to, and what it costs on a real graphics card is not measured.
- On Atlantic Road the banks of the road are rounder than the real ones of blasted rock, and the blocks on them lie apart. Shadows of houses are drawn only near the car. What the stage costs on a real graphics card is not measured.
- On Trollstigen Rv63 the shadows of the mountains on each other are worked out once, and only for the land outside the stage. The water of Stigfossen lies over the rock as a sheet and has no body. What the stage costs on a real graphics card is not measured.
- On Hamnøy a house within about 40 m of the road stops a car at its walls or at the edge of its deck; farther off nobody gets. The mirror in the water draws the whole scene a second time, at half the size. Shadows of houses are drawn only near the car. What the stage costs on a real graphics card is not measured.
- On Ørnevegen the same holds for shadows and cost. Trees stand up to 260 m from the road; the woods on the slopes across the fjord are only painted on. The waterfalls far off are flat bands on the rock, but for the Seven Sisters, which turn their full width to the eye. The threads of these are drawn some metres wide, so that they show from Ørnesvingen, 4.5 km away. From about 240 m on, the land beside the road is drawn as the mountains are, and its snow lies a little differently than near by. Beyond 6 km the mountains have a point only every 150 m.
- On Bergsbotn the same holds for shadows and cost. Trees stand up to 330 m from the road, about twice as many as on Ørnevegen; farther off the woods are only painted on. The water mirrors the sky but not the mountains, which on a calm day is what one sees there. The lamps light the ground, but not the car or the houses. In the bend at the viewpoint the line lies some two metres inside of the middle, because the real road is as wide there as a parking place.
- On Sognefjellet a wall of snow is as hard as ice; a car slides along it, but nothing breaks out of it, and a car leaves no mark in it. Its face is drawn with up to some 15 cm of relief that the rules do not know. The mountains are white with rock where they are steep; brown heath is drawn only within the land of the stage, up to about 480 m from the road. What the stage costs on a real graphics card is not measured.
- On Gamle Strynefjellsvegen the wheels leave no ruts in the gravel, and the loose stones stay where they lie however many cars pass. The bushes do not move. A car drives through bushes and over the small stones beside the road; the measured boulders and the guard stones stop it. The bushes and small stones are left out of the reflection in the lakes, and the small lakes mirror only the sky. What the stage costs on a real graphics card is not measured.
- The other stages in Norway use nothing of the Arctic Factory: its spruces, houses and rocks may only be used in development builds, so these are made in code.
- The trees are spruce, pine and bare birch, in ten shapes, each with its own height, width, lean, tone and load of snow. Within about 40 m all branches are drawn, to about 115 m a lighter shape, and beyond that a picture of the same tree. They sway a little, and more in a gust. Their shapes were compared by eye with winter photographs of Norway spruce, mountain birch and Scots pine, most of them from Norway and its neighbours; no photograph is part of them. Close by, a spruce has single twigs hanging from its boughs, a birch pale stems with brown limbs and fine dark twigs, and a pine long needles in loose sprays. Needles that touch the eye at less than about 2 m are still flat leaves. Since January 2027 the full and the light shapes have more triangles (a spruce about a sixth and a quarter more, a pine about half more, a birch about twice as many), and what that costs on a graphics card has not been measured. Their places and trunks are those of the rules, so a thin birch stops a car as hard as a spruce. That birch makes the tree line in Norway is known; how many of each kind stand on a stage was chosen, not counted, also on Trollstigen Rv63 (almost all birch, a few spruces and pines low in the valley). From far off a tree shows one of three sides, or the mirror image of one, by where it is seen from. Farther than about 42 m from the car the shadow of a tree is its picture laid on the snow, at most 34 m long; it lies on the ground of the rules and is flat, and at dusk there is none. Atlantic Road has the only wind with gusts; there the bare birches bend in them, elsewhere the trees move only in a light breeze.
- The land of the Arctic Factory has no bodies. Nobody gets there: the nearest, the icebreaker, lies 80 m from the road, and a car is put back at 30.
- The car rolls over to the side, but not over its nose. Damage is shown in words, not on the car.
- The controls for a phone have not been tried on a real one.
