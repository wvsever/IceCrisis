# Visual review, 30 December 2026 (software rendering)

Refs #265, #419, #496. This record was written by an AI agent. It is **not** an independent review, an artistic approval or a hardware result, and it changes no approval. It covers what [PB-12](pb-12-photorealism-verification.md) lists as not run.

## What was tested

- Game commit `ca01e090b623f3ed185dbdc022af05838c510018`, diagnostic camera build (`vite build --mode vpt-camera`), ordinary playable game.
- Bear GLB SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`, Factory revision `9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad`.
- Chromium with SwiftShader (software), WebGL 2 and WebGPU separately, 1920x1080, device pixel ratio 1. Frame times are meaningless here and were not recorded.
- Seeds: 20261227 (locomotion, catch, paws, snow) and 2 (water, climb, wet coat). Matched pairs use the same seed, tick, input and camera. Approach frames were drawn in a small window; the captured frame was drawn at full size.

## Coverage

| Case | WebGL 2 | WebGPU | Not covered |
| --- | --- | --- | --- |
| Views and face, dry (S01, S03) | seen | seen, except both rear paws: start-up timed out | underside, neutral light |
| Paws (S04) | seen | front paw at ticks 0, 1 and 60 | pads, underside |
| Wet, snowy (S05) | seen | seen | backlit; snowy face on WebGPU |
| Daylight, overcast, golden hour, northern lights, at low, medium, high (S06, R01) | 12 of 12 | 12 of 12 | twilight, moonlight, snowstorm and Ultra are UNSUPPORTED: the game has no such setting |
| Idle, walk, run, crouch, launch, airborne, catch, landing, climb (M01-M03) | stills seen | stills seen | playback, slow motion |
| Swim | seen | seen | |
| Missed fish, unsafe landing, finish and score, failure | NOT_RUN | NOT_RUN | |
| Fur off, clay, wireframe (S02), paw contact measured with authored markers (M04), intersections (M05) | NOT_RUN | NOT_RUN | the clips have no authored contact markers |
| Physical computers (R03) | NOT_MEASURED | NOT_MEASURED | needs hardware |

## Findings

Priorities use the PB-12 scale. All are CONFIRMED in the original images by the agent only; an independent reviewer still has to judge them. Limb and paw shape is left to #668.

| ID | Priority | Where | Images | Observation | Suspected owner | Closed when |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | P2 | Wet coat, both backends | `wet-climb-t136-*`, `wet-face-*` | Pale round spots on head, forelegs and back after a swim; reads as a leopard pattern, not as clumped wet hair | PB-08/09 | No round pale spots on the wet coat at the same ticks |
| R2 | P2 | Eye and mouth, wet close-up | `wet-face-t340-*` | Eye looks like a separate glass bead inside a loose ring; ragged mouth edge with a dark hole near the lip | PB-03/04 | Lid closes on the eyeball, unbroken lip line in the same view |
| R3 | P2 | Catch | `motion-launch-and-catch-t112-*` | The catch is counted while the fish is still well in front of a closed mouth; it reaches the mouth by tick 128 | PB-07 / VP-07 | At the catch tick the fish touches the mouth or a paw, or a visible reach covers the gap |
| R4 | P2 | Floe-edge foam, overcast and golden hour | `gameplay-high-overcast-*`, `gameplay-high-golden-hour-*`, lower left | Foam is flat bright white and does not take the colour of the light | GPU-04/05 | Foam brightness follows the light profile |
| R5 | P2 | Start of every WebGPU run, tick 0 only | `paw-tick0-webgpu` against `paw-tick0-webgl2` and `paw-tick1-webgpu` | Bear about 2 cm too high with its claws hidden in fur, low and medium. Correct from tick 1, so a player will not notice; every WebGPU anatomy image taken at tick 0 is misleading. Cause not found | WG-03 / VPT-01 | Tick 0 matches tick 1 on WebGPU, or anatomy captures are taken after the first tick |
| R6 | P2 | WebGPU breath and spray | `wet-face-t340-webgpu`, `wet-climb-t136-webgpu` | Breath is a dense pale cloud, clearly heavier than on WebGL 2; a spray sprite lies as a pale patch on the flank during the climb (weaker on WebGL 2) | GPU-07 | Matched ticks show the same density; no patch on the flank |
| R7 | P3 | Water entry | `motion-after-water-entry-t102-webgl2` | Bear is fully out of sight about 0.25 s after the splash, only foam is left; visible again by tick 117 | VP-07 / GPU-04 | Owner choice: keep the plunge, or keep part of the bear visible |
| R8 | P3 | Northern lights | `gameplay-high-aurora-*`, floe left of the bear | Bear shadow is a flat, straight-edged grey area without snow relief | WG-04 / GPU-06 | Relief stays visible inside the shadow |
| R9 | P3 | Overcast | `gameplay-high-overcast-*` | Coat looks khaki against the ice | PB-09/10 | Coat stays a light ivory in overcast light |
| R10 | P3 | Daylight, WebGPU against WebGL 2 | `gameplay-high-daylight-*`, `bear-front-*` | WebGPU sky has large grey clouds and a greyer shadow; WebGL 2 is bluer and clearer | WG-03 / GPU-06 | Same cloud cover and shadow colour at the same tick |
| R11 | P3 | Paw contact and landing | `paw-tick0-webgl2`, `motion-landing-t152-*` | Contact rings look like ripples in water; landing marker is drawn over the paws; hind feet hang over the floe edge | GPU-05 / PB-07 | Rings read as pressed snow; marker stays under the paws |
| R12 | P3 | Face, dry | `bear-face-*` | Whisker spots and mouth line break up into dark dashes | PB-04/09 | Continuous mouth line in the same view |
| R13 | P3 | Snowy coat, 20 s idle | `snowy-t1200-*` | Collected snow can hardly be told from the dry coat | PB-09 | Owner choice on how strong it should be |
| R14 | P3 | Shadow edge, daylight | `snowy-t1200-webgpu`, right edge of the shadow | Dotted pattern along the edge, visible at 100% size close up | GPU-06 | Smooth edge at 100% size |
| R15 | P3 | Swimming | `motion-swim-t150-*` | The coat above the water looks like smooth wood grain, without a fur edge | PB-08/09 | Wet fur is recognisable as fur in the same view |

## Checked and not a defect: bear fur-card detail levels

The stored error of the bear's `bear-fur` surface is too small: 0.0098 against a measured 0.206 at 1,380 triangles, and 0.0064 against 0.031 at 6,900. A player cannot see the effect:

- A simulated course of 1,620 ticks, with nine window shapes and all three camera settings, kept the bear 4.6 to 10.8 m from the camera. The full surface was drawn at every tick, because the first simpler level needs about 10.9 m. The bear itself therefore never changes level.
- Only the water reflection uses the coarsest level, on medium and high. Low does not reflect the bear.
- Shipped choice against full surface at the same tick: at most 2,096 of 2,073,600 pixels differ by more than 2 of 255, with a largest difference of 32, all in the rippling water and none on the bear.
- Forcing the full surface in the reflection would cost 12,420 triangles per frame.

The margin is small. If the camera may ever go beyond about 10.9 m, correct the error first.

## Image digests

PNGs are kept outside Git. The project store adds a metadata block to each PNG, so the file digest is that of the stored copy. The pixel digest is SHA-256 over the decoded 8-bit RGB rows and equals that of the original capture.

| Image | Stored file SHA-256 | Pixel SHA-256 |
| --- | --- | --- |
| `levels-medium-shipped-webgl2.png` | `e63f82f9f068186fa4bc35043f2913087eeefbbed4b22d95eb6dcce3543ba69a` | `30be42753e8e8a052a5b93a62af2d511386012819c0ce667fa482ff940c5bb2a` |
| `levels-medium-full-webgl2.png` | `aeeecaf7a0ccbf6ccd7cff3ceadf85cef25ae507a12451d1fe3aa4d4896c4cee` | `183f5e5ea4a13deb1c33b97223388cfe16f5387956719e48d3b6bf575a8ff3a5` |
| `levels-high-shipped-webgpu.png` | `6a5fb84528085072d59e8fa4eb11777a4e909c67ada1dd80cc0be440d6e989be` | `c7f02ba7d7b4e9136944f22fd022ceb64b5e332084929b5cf90c54bea13276e3` |
| `levels-high-full-webgpu.png` | `2f8e72eb24cd3abd7b13a13e1ec353f904640f37f31689862f1a085509ccd697` | `a72902df824cbb210f2ebaef9d0d3620ddd155c977d495c5605ad410580d1e18` |
| `bear-front-webgl2.png` | `28e42c67743fc3ede6309fa60f1652ca2f81952effb2e6c318f89779602f6faa` | `2dbef3206e49b563df1636077525decd9c7acbe4899b5d9e023e2007671d62d2` |
| `bear-front-webgpu.png` | `8187346e59175d8da75e4c072e5aa67fd894077f37a71b5c2b68e5e7407ca22e` | `75d93963b2502faa164121665d2eb9152a7e3416c1b4675f72007a4efd5cd874` |
| `bear-three-quarter-webgl2.png` | `fe34c11f6669651c17633e01537a2d4bac5b0380720e6eab724e456e08ba0c6d` | `b0e94a51265234949954269f50a2a07ca07c17f742d0a6f407950e6fdc2167b9` |
| `bear-three-quarter-webgpu.png` | `fc4a7976c21b4c47e36ce323b3356498bf4418ea878d0902dfd858780306cf4e` | `54e3eed5a2122bddedbd5f0c30c61d7d9b5a54fcaf50297a318c1efd95ff8efb` |
| `bear-face-webgl2.png` | `d067e7262ff5a169e8614f968f07905c5229dce3371a443bd2e5f7e75d9ffd55` | `02db3d007261176fbfb1bff3ca105d11cf0ca572f1ef6e46e6e4cc3703a3d331` |
| `bear-face-webgpu.png` | `0d029b93cc0093fe1e1cc2cd42a13c544b59a81d481136f6281083f4e3ad88ab` | `950cf8808edf53f4f56a41bae3e389b7ea617bffcab604721f4d1ffaff817cdc` |
| `bear-left-webgl2.png` | `a6139b19ea7c4e257bdb8c62631ca2603e7f6c78a55639b106f66aa45a0bf67a` | `23420d500097030296bd6c5f4efd11925ba6b74ea279d2cb8c8885d46747061d` |
| `bear-rear-webgl2.png` | `ab53ad31a96846eab60007c52e83ccdeda2e92964625f0800ae67bbc4f745cd6` | `246f110f9c448fdcdfea42851b6ec7365a0c98522a6f5547d10661923fdf41f6` |
| `paw-tick0-webgl2.png` | `f8a6cc84660cc118ed1b2dae64572c84e33ca366debb2e0e947e6a365849f3d6` | `afb6a80a4a0bb965bd5d94e2a93cebb1b673be748faf0e7d9d1c779df3928a55` |
| `paw-tick0-webgpu.png` | `f044e89c10a7d1a9144c2f03b8191b8c7d6ecf0539a2910e23921afb8193af79` | `6c26ba821eb990f190a3fa34fa2905cca8da873eff92b9c306856ed34720708d` |
| `paw-tick1-webgpu.png` | `9d096d4d2c6de94c449ae7d06479bd1e8ffa51022322ad2c0e9cf385e119449a` | `4349f1446c424f6069702789527dde5822c7421701949a4a7159a04529325101` |
| `wet-climb-t136-webgl2.png` | `2d05b6a2a581304355ac13dffea69833c0cae901bd50895583dc03fe397266ca` | `c755b2e760f3ef6fb43eaef954874e462ca922b5f56e12aa63b1b1b977601dc2` |
| `wet-climb-t136-webgpu.png` | `574c1a006620c74d9453bcfd918747bf0a2f014ae561bf10819da1c733dc87a5` | `6596d470acd6063171492392a5321848bae2b26932bcda2038a55c6ca4be5ead` |
| `wet-face-t240-webgl2.png` | `1d91b9ab715204464fff616a8ae520ce5dcc7832c9b84fab224072d186dd6f52` | `7c24118ed6020df67e8822ecb8eb2aa002d15237005fdc7fb65b93ef8595f0c4` |
| `wet-face-t240-webgpu.png` | `58a794c2948c497ad0cceb036ff3db80247517a031ebd7301b75f1b9b6111984` | `2a857be4f634bb0d31c38c137b74e072389315b9a8fa96da7e1fcf42f4778cda` |
| `wet-face-t340-webgl2.png` | `b790d8a60a9f20f3f00d93af98d68a8139d6a34d75c45bc606089f86b98dd4d6` | `6aa9bbb0ed6463e22ed658c53c66de4e50f125a12c1880e0cc6099abe381bd9f` |
| `wet-face-t340-webgpu.png` | `9e5a2ac4f65d0d28494d9091421f90eb49a2e3dbffb1488f91dda16cb8247991` | `f7569127ee575b4b5d46d52dc13e112a33bf9715f72ae5a8ac3c4917d0c0a0af` |
| `snowy-t1200-webgl2.png` | `941dd43fb9e2e6feb2263f9ad5e56460b97824ca554a74b8f4d4d155b88147ca` | `5292ea11878dddb0f0d5ce5249c8a5804de6291ec0729d93fad459f24e0aab10` |
| `snowy-t1200-webgpu.png` | `91bbbe7f64845e642b24487edce817da550ac5c81e2a8c1c558d658fde8c347b` | `f7e83e1dc78438b9420d8bf9fe7d7277ee13a96fbfb95ca3fb31ac171090ac19` |
| `snowy-face-t1200-webgl2.png` | `5acc80b179cb9a730d553acf20b474a6f8734de3b1e2d7c6221e1d1ee33fb973` | `579537622a10b003f74112c870893b357afcb3a25e3cb01d8b07e09023baaa09` |
| `motion-idle-t30-webgl2.png` | `cbe8fd374d3975ada997e8d540538462a5231e2cd188840781ae946a56c005fb` | `723c55e9a2bd7c15e4a05f539a6cebdfa8397b949558f41fa1b48978fd12fcbf` |
| `motion-walk-t120-webgl2.png` | `e58a68f246300b989356780d38d91a9dca82d28883c83e72d3bbdc44d4ac0f70` | `9166ac39b8d1d96d0f5d7555e0a57a618cab122e75f918616303f4ad0faaf8a0` |
| `motion-walk-later-t135-webgl2.png` | `d3a17b5ae96015ecdd19754808248f9eafb18201fe12a87e93c9a34fe21d52b7` | `c14cb0a2f52e88611b31ec8e6ad02e1bf85ecc4ec1af3c2f8669155cc425daae` |
| `motion-run-t205-webgl2.png` | `60964a616f32d4fc24db324e2b49764b26f6354e1ec94aa77337ff248c710b96` | `764666397bd285a6befd012bb78bc2a889e9f81987e6f58c6b7fcb1899eeaa17` |
| `motion-crouch-t107-webgl2.png` | `de9dd3efe643f06e2dc0da98acf777f17f3a594fe00543d4f92f936ee432d7b3` | `0b30247e3540f10df3fbc33a03f2b6d03a4674cd1bbe4f06f4a2ef574eb25aa3` |
| `motion-launch-and-catch-t112-webgl2.png` | `c9b9c8905ceea34a272887bde63ef6f56a455ec9e4687ca84971077b90a2c639` | `8c17a2cfab525ae45225fdbf57d03cdf8ac8b0fe226f368c8d5cb53068567c8d` |
| `motion-airborne-t128-webgl2.png` | `7f77c50c1428e2c09a2d6edafd7020f494a10a52b1244e63ec80dd4bc33d90b1` | `cae467709efd29a92533153026fcac6e44c076686c7e62a784e20775afc61803` |
| `motion-landing-t152-webgl2.png` | `ee873d02954e22cc7479694b5eb5acc07686f7639ab5eea7bb21d4454ea4559b` | `39ccd3e5d3644c0b520c4fe78139f99292e7d0849264e96fdc366d11100b299c` |
| `motion-after-water-entry-t102-webgl2.png` | `80c6e25968701ad3f7a195d82215d2ca65852e1750734f4fa2ff92328c5085d6` | `5f63c87ac5de54e678e58a887415159dfed7ad82f2d572740cd5d6cfb2721dba` |
| `motion-swim-t150-webgl2.png` | `92d61843f5f5f2018939aa56c80cc53b290bdea0b199dc9d55caa183de676706` | `670a0b954a3470f981ef62e424b0b819e40774f1f15818399c1314f32d3a3e0f` |
| `motion-launch-and-catch-t112-webgpu.png` | `baf6777681b7d0a2e8821ebd335e6ef388ce1ef51ffd4cb0fd1d76253b74dd94` | `4dc65255cf984f9875b7810f0f2f9e3fa41cfacf5c6020ee2a8910f48ac0b9f1` |
| `motion-landing-t152-webgpu.png` | `77e3f839d9185dfa97411126324e567cb572853a5f51f14ce4187a72c513d127` | `49c9b94630f8034667ea0d08d4cbe57c4de5f39207dccbfbf29c21e94d179229` |
| `motion-swim-t150-webgpu.png` | `56053533c81b14e259babd38227e96926e7dad3da4e6fd3ae372839a18c364eb` | `9167e495ac3286798a42c06656df2e9bd4f9bf2f4e3870121f7985af6948c0b4` |
| `gameplay-high-daylight-webgl2.png` | `24634affa0241862780c478de77747d9d18d4e7db74facff9b42997572d31a28` | `291231a960108eb19da4cce7bf3b5ca284a1d778ebd40b4f207b07a373f4fbf1` |
| `gameplay-high-daylight-webgpu.png` | `7149df8e96f1cc7265e06cd5665896ff23361adaa2ebc734c9671202a4f38150` | `6e08324912dad4a67c7166d8f9dad2802d9af9b4cafe78f6dafde0e517feaff8` |
| `gameplay-high-overcast-webgl2.png` | `ad7ca94d1f786fbce23960091838e26d3c653f11b668d68da18a7189249dc614` | `96085c1ef07c32ddfa08778fe5f64f5e3966c779f97f8aa793942117e29e0cd4` |
| `gameplay-high-overcast-webgpu.png` | `c9b34bdd06ec30285ae4cb66abeaf898c40a5aef90381670bee504df53e69cbb` | `3d7b9e34b2a7b273b2d62528f6c3b69be103cdfb68323eddf4382a91109f39ac` |
| `gameplay-high-golden-hour-webgl2.png` | `15f3a013942ddb464c218e2828bf62b797d959d50bea4f04da46f8a510623685` | `48d87b818b9b9a5dd15959f7fa7bd3541d8d9b0abb2f248259e73fd0e48275de` |
| `gameplay-high-golden-hour-webgpu.png` | `25700dbb71e221977b5e0e2ca348e4383a30b10bc54ce269d1f13fe63424b331` | `04b52aacd76ad009b03ce85dfcb903fdec81777405ef2e56e5ccc5cc2d039648` |
| `gameplay-high-aurora-webgl2.png` | `0dc8d9f7549af16178c5ca837669d59ee3fe5ac6bfe13c0dfb2f9a1425229f40` | `db22647b0ea2ac6641248bd582b4d0859d469585d31370ffe5889ee44ab93b59` |
| `gameplay-high-aurora-webgpu.png` | `d2f936ffb42f88acabde023130ef7ac3f732e7c9b1a269b50a1841f4abd8ef2a` | `7892d87b8c870d667fda4f3605ac3c58d10b4fc5a7984d1408ed4d15966f6c55` |
| `gameplay-medium-daylight-webgl2.png` | `35378505052f6fb3b7159ec6a0fb58f63dfdf8578faaeed29544933bc416d62e` | `589ba5c68783540ba72865240f08c9a147069bf28229e0f4db6e98eb6f106231` |
| `gameplay-medium-aurora-webgl2.png` | `1d8b58b245fcfffa3e6febfc9adc1582a35acb721196326b8ee2a01a8e48e48e` | `f748a76fa2210f5bfbabbd4657339c5fd6bb817d6d569040c6c3f4c71c834205` |
| `gameplay-low-daylight-webgl2.png` | `538758459a307c210d94fee78ff01dcc776663206165e70ba7fef0c1e8a8ea0d` | `418a4b06b063eaf738c2894e10ea130b53eeef086ea3c6abd4c2597db6adaa1f` |
| `gameplay-low-aurora-webgl2.png` | `e14bae4d1e6981716825b127becbb9b69b41efe71fdd4b316835f1ffca1a7d9b` | `344608b5115e178e12e2b1524217cc518bd93febc6ccd6dfa8fc557367868f31` |
| `levels-crop-and-difference-webgl2-t86.png` | `9f9d95363f99f75adeae9251f536e666d85c6e7c91f323a71b16a7857be387b0` | `4658cbc8dd7a7828b4f7c16c6f822e2cb15fba27f815fe098afad5c3503875ad` |
