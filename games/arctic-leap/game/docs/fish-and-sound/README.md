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
The files in [`sounds/`](sounds) were added with the owner's approval on 30 December 2026, for listening only. The game does not load them. They are original work of this repository, made in code without recordings, and stored as MP3 at 112 kbit/s.

Start with the same 26 seconds of play: [today](sounds/scene-now.mp3) and [proposed](sounds/scene-proposed.mp3). The single sounds below are louder than in the game.

| Sound | Today | Proposed |
|---|---|---|
| Wind and water | [today](sounds/now-ambience.mp3) | [wind](sounds/new-wind.mp3), [water on ice](sounds/new-lap.mp3) |
| Paws on snow | [today](sounds/now-step.mp3) | [sketch](sounds/new-step.mp3) |
| Splash | [today](sounds/now-splash.mp3) | [sketch](sounds/new-splash.mp3) |
| Climbing out | [today](sounds/now-climb.mp3) | [sketch](sounds/new-climb.mp3) |
| Fish leaps | [today](sounds/now-fish-out.mp3) | [sketch](sounds/new-fish-out.mp3) |
| Fish goes in | [today](sounds/now-fish-in.mp3) | [sketch](sounds/new-fish-in.mp3) |
| Catch | [today](sounds/now-catch.mp3) | [sketch](sounds/new-catch.mp3) |
| Cracking ice | no sound | [sketch](sounds/new-ice-crack.mp3) |
| Groaning ice | no sound | [sketch](sounds/new-ice-groan.mp3) |
| Breathing | no sound | [sketch](sounds/new-breath.mp3) |
| Shaking dry | no sound | [sketch](sounds/new-shake.mp3) |

Only pitch range, length and loudness were checked; nobody has judged the sketches by ear yet.

[`sketches.ts`](sketches.ts) makes the proposed sounds. To make all of them again as WAV files, run this in `games/arctic-leap/game`, with a folder outside the repository:

```sh
node docs/fish-and-sound/listen.mjs /tmp/arctic-sounds
```
