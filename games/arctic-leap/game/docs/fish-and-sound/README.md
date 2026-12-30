# Fish and sound: proposed plan

Status: proposal, waiting for the owner's approval. Nothing here is part of the game, and no build includes it.

## The plan, in order
One pull request per step. The order was adjusted on 30 December 2026, after main had moved to `d1a886a4`.

1. **Water around the leap.** Water streams off the fish and drops trail from its tail. It goes back in with a narrow upward jet, a small crown of drops and foam that closes over it. The ring that announces a fish stays as it is.
2. **Sound of the place.** Gusting wind, water against the ice edge, and now and then a distant crack or groan. These are atmosphere only and never mean danger.
3. **Sound of the bear and the fish.** Paws on cold snow, breathing, a deep splash, climbing out, and shaking dry in time with the picture.
4. **A convincing catch.** The jaw closes as the fish arrives, the fish thrashes and water flies off. The fish is adjusted to the bear's jaw, not the bear.
5. **The rest of the fish.** Light through the fins and a stronger body wave. Wetter skin, a slight shimmer and smooth turns under water are on main already.

Rules, fish paths, timing, scores and courses stay the same, and so do the bear, sky, water, ice and snow. Steps 1, 4 and 5 must work with both WebGPU and WebGL.

## Open questions for the owner
- Is this order approved?
- May the two-note chime in the catch sound go? The tones for a safe landing and a full charge would stay.

## Before-pictures
Taken on 28 December 2026 from `74d4759`, on Medium, with a software renderer. **They are out of date:** the skin of the fish has changed since. Each pull request needs new ones. All were taken with a free camera, closer than in play, and are cropped.

| Picture | Shows |
|---|---|
| ![Fish at the top of its leap](leap.jpg) | Top of the leap: dull skin, no water coming off |
| ![Rings and a few drops](entry.jpg) | Just after it goes back in: rings and a handful of drops |
| ![Closed mouth, fish below the chin](catch1.jpg) | 0.15 s after a catch: the mouth is shut, the fish is below the chin |
| ![Fish in the closed mouth](catch2.jpg) | 0.28 s after a catch: no water flies off |

## Sound sketches
[`sketches.ts`](sketches.ts) makes the proposed sounds in code, without recordings. To compare them with today's sounds, run this in `games/arctic-leap/game`, with a folder outside the repository:

```sh
node docs/fish-and-sound/listen.mjs /tmp/arctic-sounds
```

`scene-now.wav` and `scene-proposed.wav` play the same 26 seconds of play. The other files hold single sounds, louder than in the game. Only pitch range, length and loudness were checked; nobody has judged the sketches by ear yet.
