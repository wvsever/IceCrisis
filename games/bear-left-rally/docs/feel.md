# How the car has to feel

Nobody has driven it by hand on a real graphics card yet, so these are aims that were worked out, not proved. Each one that has a number is checked in `tests/feel.test.ts`, with keys that are all or nothing. The notes of the owner decide what changes.

| Aim | Number | First version | Now |
|---|---|---|---|
| Quick, but the road decides | 0 to 100 km/h on packed snow in 4.5 to 5.5 s | 5.1 s | 5.1 s |
| Brakes that need planning | 100 km/h to a stop in 50 to 62 m | 56 m | 56 m |
| A key that is held gives the most grip, without swinging | at 108 km/h the yaw varies less than 6 degrees a second after 2 s | varied by 14, and by 25 at 144 km/h | 2 to 4 |
| It answers at once | 90% of the turn within 0.4 s | 0.33 s | 0.37 s |
| It runs straight after a tap | within 0.8 s, up to 145 km/h | 1.7 s | 0.53 s |
| A slide can be caught | by somebody who is 0.2 s late, on packed snow, ice and loose snow | grew until the car spun | settles |
| A slide can be held | key and gas held: 20 to 60 degrees, and it ends when the key is let go | yes | yes |
| The handbrake turns it round | within 2.6 s from 50 and 72 km/h | 2.3 s | 2.3 s |

What changed for that, in the engine's `sim/car.ts`:

- At speed a full key used to ask for about twice the angle that the tyres can use, so the front slid, bit and slid again. Now it asks for a little more than the best grip. Against a slide there is still the whole lock.
- The help with slides looks 0.3 s ahead. It meets a slide that is growing and lets go of one that ends. Before, it was always late, and with a driver who is also late the tail swung wider each time.
- The help is off while the handbrake is pulled, and smaller while the driver steers on into the turn with the tail far out.

## After the first drive by a person, 2 January 2027

The owner drove with keys and found it "an oil tanker". The numbers above had been met and still were not enough: they asked for a car that does not swing, not for one that answers. On packed snow at 79 km/h a held key moved the car 0.42 m sideways in the first half second; now about twice as much.

- A key turns the whole wheel in an eighth of a second (`src/keys.ts`), not in more than a quarter.
- The tyres hold 1.35 times better sideways (`corner`), as studs bite in the snow, and the nose turns in with the wheel and not only after the front tyres have pulled it round (`nimble`, both in the engine's `sim/car.ts`).
- The camera follows a turn in about a tenth of a second, and looks more along the nose.

## Test drive

For whoever has a computer with a real graphics card. It takes about ten minutes.

1. `npm ci && npm run build && npm run preview` in this folder, and open the address in Chrome or Edge.
2. In the menu, open "How fast is it here?" and press Measure. It draws four places with and without the snow.
3. Drive the stage twice, with the keys, and once with a gamepad if there is one.
4. Press Copy under "How fast is it here?" and send the words: they name the card, the times of the pictures and what the snow costs. The game itself sends nothing.

And answer, in a word or two each:

| | |
|---|---|
| Steering | Too slow, too nervous, or right? Different at low and at high speed? |
| Grip | Does it slide too little, too much, or when you want it to? |
| Weight | Do you feel it lean and nod when you brake and turn? |
| Handbrake | Does it bring you round a hairpin? |
| Camera | Too far, too near, too stiff, too loose? Did you feel sick? |
| Speed | Does 100 km/h feel like 100 km/h? |
| Notes | Too early, too late, or right? |
| Sound | What is missing, and what annoys? |

### The second version: keys and trouble

Wouter: "I'm driving with a keyboard. It's very difficult and sound is strange too." `tests/person.ts` drives all twelve stages as a person with keys does: a key is down or up, the eyes are 0.24 to 0.3 s late, the hands change a key at most five to seven times a second, and bends are misjudged by up to 30%.

- What cost most was not the clock but being stuck: pushing against ice or a bank for minutes, in third gear, with nobody saying that R helps. A car that pushes for three seconds without moving is now put back, and the gearbox goes down when the car stands.
- `src/sim/help.ts` takes the gas off and brakes when a bend comes too fast, and adds wheel that is missing. It never turns against the player and can be switched off in the menu. It does not touch a gamepad.
- The engine loses less of its power by blows.
- The simulated person shows that a stage can be driven with such hands. It cannot tell whether that is fun.

### The gearbox and the time beside the road

The same driver showed two more things. The automatic gearbox changed up and down all the time when the wheels spun: 68 times a minute on Trollstigen, often twice within a second. That was heard as a nervous engine. Its limits no longer overlap, and now it changes about ten times a minute. And a car that had left the road spent up to 40 seconds in the deep snow, while being put back costs five. After four seconds beside the road the game says that R helps, and after twelve it puts the car back.

`node e2e/person.mjs <folder> --gpu` drives the built game in the same way with real key presses, for a computer with a graphics card.

### After the first drives with real keys on the laptop

Six stages with `e2e/person.mjs` showed a fault that no test had: a car that only touched a wall or railing stopped dead, from 58 to 13 km/h, and then pushed against it. Walls are rows of pieces, and the nose caught on the next one. Pieces that go on in one another now push straight away from the wall (`joined` in `arctic-engine/sim/solid.ts`), so a car slides along: 72 km/h at 9 degrees keeps 68.

- The eye behind the car is higher and farther, so the road and the next bend are seen over the roof.
- While the front wheels lock, the brake key lets go for a moment, so the car still steers. It costs up to an eighth more way, or a little more on ice.
- A car that creeps against something counts as stuck. Being put back mends half of the damage to engine and steering.

The simulated person then drove 13 stages with hardly a blow. Strynefjellsvegen is the one that still catches them.

### The levels

The simulated person of `tests/person.ts` drove all 16 stages at each [level](../README.md#difficulty), as somebody slow, usual and daring (2 January 2027). Nobody has driven the levels by hand yet.

- **Beginner:** nobody left the road or hit anything on any stage, and the slow one came home 3 to 7% over the gold time of Intermediate. The medals of Beginner are set around that.
- **Intermediate:** the slow one came home 5 to 12% over gold, and hit something on one stage (Gamle Strynefjellsvegen).
- **Expert:** the slow one was put back on 10 of 16 stages and came home 4 to 33% over the gold of Intermediate. The daring one was fastest of all on some stages, 9% under that gold, and lost a lot on others.
- The medals of Expert are won by the driver of the menu with 0.82, 0.74 and 0.66 of the grip, without hitting anything. Intermediate asks 0.74, 0.66 and 0.56.
