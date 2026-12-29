# VQ-03 — profile-correct node sky light transport

Baseline: `35b701920f5762c6fb9c1f215a28607570a12af1`. Coordinate with GPU-06 (open PR #406) and GPU-01 (open PR #401); no shared scene lifecycle, shader architecture, assets or gameplay state changes.

## Correctness increment

The shared TSL sky previously used daylight angular disc edges for every profile and constant daylight radiance below the horizon. This leaked unattenuated blue/green radiance into the night sky, PMREM bake and any analytic reflection ray sampling the lower hemisphere. The new helpers honor the profile's authored cosine edges and apply its existing night fill channel-by-channel to the lower hemisphere, matching the corresponding legacy sky inputs. The PMREM continues to omit the direct disc and remain linear, with exposure applied only at display. The daylight constants are unchanged. No extra light, texture, pass, frame-dependent noise or per-pixel operation beyond the existing graph is introduced: the profile values are resolved when the graph is constructed.

This is not a full night-sky migration: moon-face detail, stars, aurora, calibrated snow bounce and twilight remain separate work. The radiance values are artistic linear inputs, not measured physical units. Do not compensate for dark characters by arbitrarily raising all exposures or adding an unrelated fill light.

## Acceptance and evidence

Run the new unit tests through mandatory exact-head GitHub Actions. They check profile inputs, bounded authored angular edges, night attenuation, exposure independence and graph construction; they do not prove GPU execution.

After playable GPU-01 integration, compare baseline and candidate using the same actual backend, seed 42, camera, viewport, quality and fixed gameplay tick. Capture daylight and aurora first; add golden-hour/twilight only after a shared selectable profile is implemented and its environment consumers are qualified. Include dry bear on snow, swimming bear, near and distant ice, sunward and anti-sunward ocean, shadowed paws and horizon. Record linear radiance probes (if available), display clipping, shadow detail, draw/triangle counts, frame-time distributions and GPU timings where supported. Distinguish software timings from physical-device measurements. Review matched captures with GPU-06 and VQ-07; no numerical performance target or artistic acceptance before physical laptop evidence. No matched captures or measured GPU timings are available at authoring.

## Selectable golden hour

The next increment starts from merged `6b5760a5cb2a1122df4f5c9814c89fedab8b2b90`. `golden-hour` is an explicit static title-page choice using the existing URL/storage, game and shared profile mechanisms. Direct light is lower and warmer than daylight; the horizon and haze share a warm palette, with cooler upper sky for material contrast. Exposure remains at the daylight value to avoid compensating by globally brightening the frame. The profile does not use night-only aurora, moon-face, camera fill or cue modifications. No time-varying interpolation or gameplay state is introduced. Profile values are a provisional artistic choice pending actual captures, not physical measurements. VQ-07 #414 owns the active sky shader changes; GPU-01 #401 owns renderer integration, so neither path is edited here.

The existing daylight browser spec gains a golden-hour starting-floe witness, with matching seed 42, medium quality and initial viewpoint; it records actual tick and rendering statistics and captures the canvas. These are comparable initial-state diagnostics, not fixed-tick parity or physical GPU qualification. Daylight and aurora remain selectable with unchanged constants. Twilight is intentionally not selectable yet: a below-horizon sun, independent indirect radiance and lower-hemisphere shading require coordination with VQ-07. Review clipping, silhouette readability and long shadows on both actual backends before accepting the new palette.
