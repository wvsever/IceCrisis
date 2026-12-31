# Speed before the refactoring

The measurements of issues [#940](https://github.com/wvsever/IceCrisis/issues/940) to [#949](https://github.com/wvsever/IceCrisis/issues/949) and their comments, copied on 31 December 2026. Nothing here was measured again, and nothing comes from software drawing.

**One laptop:** Intel Arc integrated graphics (xe-lpg), native WebGPU, 1920×1080 unless the row says otherwise. Its screen, or the browser without a window, shows at most about 55 or 56 frames per second, so frames over 33 ms say more than the frame rate there. Runs of the same build differ a lot: once 30 and once 89 long frames.

"Two runs" are written as a / b. Card and script are medians in milliseconds for one frame. "-" was not given in the source. The numbers of different commits are only comparable where the source compares them.

## Starting point of each game

The newest measurement of each. After a game has been moved it is measured once, the same way, and compared with this.

| Game, place | Commit | Frames per second | Card ms | Script ms | Frames over 33 ms | Remark | Source |
|---|---|---|---|---|---|---|---|
| Ice Race, Pack Ice, race of 40 s | `3287670e` | 47.5 | 13.7 | 18.1 | 326 | One run | [#942](https://github.com/wvsever/IceCrisis/issues/942#issuecomment-8261549045) |
| Ice Race, Harbour Run | `3287670e` | 48.5 | 13.9 | 17.7 | 291 | One run | the same |
| Ice Race, Platform Slalom (trial) | `3287670e` | 53.4 | 12.2 | 14.0 | 101 | One run; probably without factory objects | [#943](https://github.com/wvsever/IceCrisis/issues/943#issuecomment-8261549280) |
| Ice Race, Fjell Trail (trial) | `3287670e` | 47.5 | 15.1 | 12.0 | 327 | One run, other work on the laptop | [#944](https://github.com/wvsever/IceCrisis/issues/944#issuecomment-8261549499) |
| Ice Race, Icebreaker Passage (trial) | `3287670e` | 40.3 | 18.1 | 21.4 | 609 | One run, drawn at 80% of the size | [#940](https://github.com/wvsever/IceCrisis/issues/940#issuecomment-8261548779) |
| Last Bear Standing, start | `a5f79cfd` | 51.6 | 14.7 | 7.3 | - | Mean of two runs | [#945](https://github.com/wvsever/IceCrisis/issues/945#issuecomment-8260876092) |
| Last Bear Standing, cracking ice | `a5f79cfd` | 42.9 | 18.7 | 6.0 | - | Mean of two runs | the same |
| Last Bear Standing, storm | `a5f79cfd` | 52.6 | 15.1 | 4.5 | - | Mean of two runs | the same |
| Arctic Rescue, `play` | `a5f79cfd` | not known | 12.0 | 6.9 | - | One run, drawn at 1536×864 | [#946](https://github.com/wvsever/IceCrisis/issues/946#issuecomment-8260666233) |
| Arctic Rescue, `crack` | `a5f79cfd` | not known | 11.7 | 4.5 | - | One run, mostly drawn at 1228×691 | the same |
| Last Ice, level 2, 16 places | `7d5d256a` | about 26 (38.2 ms) | 28.5 | 35.6 | - | 1280×720, 1,012 draw calls | [#947](https://github.com/wvsever/IceCrisis/issues/947#issuecomment-8260488630) |
| Arctic Leap, standing at the start | `8faff6f6` | about 56 | about 10 | - | - | High quality, daylight | [#948](https://github.com/wvsever/IceCrisis/issues/948) |
| Arctic Leap, fall into the water | `3a9427d6` | 55.5 / 56.3 | 11.8 | - | 0 to 2 | About 3 s for each run | [#948](https://github.com/wvsever/IceCrisis/issues/948#issuecomment-8260571083) |

`3287670e` is the head of #955, `a5f79cfd` was main before #937. The moves start later, at `a8557de5`, which nobody has measured.

## Per pass

| Where | Whole frame | Main scene | Mirror | Shadows | Compute | Last pass | Source |
|---|---|---|---|---|---|---|---|
| Last Bear Standing `a5f79cfd`, start | 14.7 | 10.6 | 1.5 | 0.20 | 1.6 | 0.7 | #945 |
| Last Bear Standing `a5f79cfd`, cracking ice | 18.7 | 14.3 | 1.9 | 0.20 | 1.5 | 0.8 | #945 |
| Last Bear Standing `a5f79cfd`, storm | 15.1 | 11.2 | 1.2 | 0.13 | 1.6 | 0.8 | #945 |
| Arctic Rescue `a5f79cfd`, `play` at 1536×864 | 12.0 | 8.4 | 1.0 | 0.9 | 1.0 | - | #946 |
| Arctic Rescue `a5f79cfd`, `crack` at mostly 1228×691 | 11.7 | 7.8 | 2.1 | - | - | - | #946 |

The last pass is dearer than its own time, as the main scene gets slower with it. Leaving it out altogether saves 3.3, 3.9 and 3.4 ms in the three places of Last Bear Standing (`676f447a`, [#941](https://github.com/wvsever/IceCrisis/issues/941)) and about 2.4 ms in Arctic Rescue `play`.

Ice Race on the older main `15dee423`, Pack Ice / Harbour Run: boats and bears 2.8 / 3.4, water 1.75 / 1.6, near shadows 1.2 / 1.5, edge smoothing 1.1 / 1.6, buildings 0.7 / 1.6, rock and glacier 1.0 / 0.7 ([#942](https://github.com/wvsever/IceCrisis/issues/942)).

## Earlier versions

For the history of a number. Not a starting point.

| Game, place | Commit | Frames per second | Card ms | Script ms | Frames over 33 ms | Source |
|---|---|---|---|---|---|---|
| Pack Ice | `15dee423` | 55.3 / 55.4 | 8.8 / 8.7 | 14.6 / 14.4 | 15 / 3 | #942 |
| Pack Ice | `ccf9c3a2` | 53.6 / 54.5 | 12.0 / 11.3 | 16.3 / 14.6 | 86 / 48 | #942 |
| Harbour Run | `15dee423` | 55.5 / 55.3 | 9.4 / 9.3 | 14.0 / 13.5 | 4 / 11 | #942 |
| Harbour Run | `ccf9c3a2` | 53.8 / 54.8 | 12.8 / 12.4 | 15.2 / 14.9 | 78 / 40 | #942 |
| Harbour Run, with factory objects | `8646a5d6` | 47.1 / 44.7 | 20.6 / 21.2, with waiting | 16.8 / 16.5 | - | #940 |
| Icebreaker Passage, with factory objects | `8646a5d6` | 16.2 / 19.0 | 59.1 / 49.0, with waiting | 18.5 / 20.8 | - | #940 |
| Platform Slalom, with factory objects | `b6affc62` | 53.6 / 55.3 | - | - | - | #943 |
| Platform Slalom, with factory objects | `ccf9c3a2` | 48 | 19.8 | 14 | 195 / 235 | #943 |
| Platform Slalom, with factory objects | `45383680` | 49 | 19.3 | 13 | 236 / 263 | #943 |
| Fjell Trail | `cd03d06e` | 54.2 / 52.5 | 16.1 / 16.6, with waiting | 9.0 / 9.2 | 63 / 125 | #944 |
| Fjell Trail | `34716c27` | 47 / 48 | 19.6 / 18.8 | 11.1 / 11.1 | 326 / 284 | #944 |
| Last Bear Standing, start / cracking ice / storm | `676f447a` | 52 / 42 / 53 | 14.9 / 19.7 / 14.9 | 6.8 / 7.5 / 5.6 | - | #945 |
| Last Ice, level 2 | `15dee423` | 61.9 ms a frame | - | - | - | #947 |
| Last Ice, level 2 | `bd633b3a` | 62.7 ms a frame | 53.4 | 60.2 | - | #947 |
| Arctic Leap, standing | `15dee423` | 51 to 52 | - | - | - | #948 |
| Arctic Leap, fall into the water | `15dee423` | 52.9 / 53.1 | 9.1 / 9.2 | - | 10 | #948 |

## Never measured

- Any other graphics card.
- Arctic Rescue at full size, and its frame rate.
- Last Ice level 1, and Last Ice at 1920×1080.
- Arctic Leap in snowfall, at golden hour and at night, and its script time.
- The last pass by name in Ice Race.
- The Arctic Factory's own scenes ([#949](https://github.com/wvsever/IceCrisis/issues/949)). Counted, not timed: 2.5 to 4 times as many triangles as before, and about 177 MB for the trial build of Ice Race with factory objects.

The issues name files with raw measurements "in the project files". They are not in the shared files of the refactoring project, so these tables were made from the text of the issues alone.
