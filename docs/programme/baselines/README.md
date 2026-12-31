# Baselines

How the games looked and what they cost before code moved. Made for [AE-10](../statements/AE-10.md), step 1, and used by every pull request that moves drawing code.

| File | What it is |
|---|---|
| [views.json](views.json) | The fixed views: 54 pictures of 1280×720, of every game but Last Ice |
| [pictures-a8557de5.json](pictures-a8557de5.json) | Size and SHA-256 of each picture of the baseline, with settings |
| [speed-before.md](speed-before.md) | Every speed measurement from before the refactoring, with its source |
| `baseline.mjs` | Takes a set, checks that its pictures show something, and compares two sets |

The pictures are in the shared project files: `/mnt/project-files/ae-10/baseline-a8557de5/`. The game code is that of `a8557de5`, before the first move. The commit in the manifest, `5db707f6`, only adds the corrected capture scripts.

**Last Ice is still to come.** In software one of its frames takes about half a minute, so its capture script has to change first. No drawing code of Last Ice moves before its pictures are here too.

The pictures stay out of Git ([decision 0006](../../architecture/decisions/0006-large-files-stay-out-of-git.md)) and are never overwritten.

## Show that a move is harmless

```
node docs/programme/baselines/baseline.mjs build
node docs/programme/baselines/baseline.mjs take /tmp/after
node docs/programme/baselines/baseline.mjs compare /mnt/project-files/ae-10/baseline-a8557de5 /tmp/after
```

- `take` fails when a picture is empty or nearly one colour, has another size, or was not drawn with WebGPU. `check <folder>` looks at an older set. The limits are in [`arctic-engine/debug/picture.ts`](../../../arctic-engine/debug/picture.ts).
- `take /tmp/after last-bear-standing,arctic-rescue` draws only the parts you touched. The names are in `views.json`. `compare` names the others and leaves them out.
- Needs Node 22.18, and the Chromium of the Playwright version in the games.
- **Compare on one machine if you can.** Equal bytes were shown on one machine with one browser. On another processor or browser version, draw the old commit there as well and compare with that.
- Everything together takes roughly 40 minutes on 4 cores, a third of it for Arctic Leap. Two or three parts can run at once, but not two of Arctic Leap, as they share a port.
- A picture that differs is explained in the pull request. When it is meant to differ, both pictures are shown there.

## Two sets of the same commit

On one machine, 4 cores with SwiftShader, browser 159.0.8154.112, with other captures running beside it: **50 of the 54 pictures are equal byte for byte.**

**Four are not, and cannot be used yet:** Arctic Leap in the water (`splash`, `swimming`, `climbing`, `out`). The likely cause is that the game draws fewer pixels when drawing takes long. New ones follow with a corrected capture script.

This was not so at first. Two capture scripts let time and chance into the picture, and were corrected before the baseline was taken:

| Game | What differed | Now |
|---|---|---|
| Ice Race | Drifting ice in the mirror of the water: it moved on from loading until the first picture | The clock of the page stands still |
| Arctic Rescue | Snow, bears and frames that were left out when drawing was slow | Seeded chance, a fixed clock, each frame waited for |

Last Bear Standing, and Arctic Leap outside the water, already gave equal pictures.

## What it does not say

- Nothing about speed. All of it is drawn by the processor (SwiftShader).
- Nothing about WebGL 2, about sound, or about whether a picture is good.
- Pictures from a real graphics card are not part of it. There the games look the same in kind but not in every point.
- Platform Slalom, Icebreaker Passage and Fjell Trail are drawn without Arctic Factory objects, so the platforms are plain blocks there. That is a known state ([#943](https://github.com/wvsever/IceCrisis/issues/943)).
- Views depend on the order in which they are taken. Compare whole parts, not a part with fewer views.
