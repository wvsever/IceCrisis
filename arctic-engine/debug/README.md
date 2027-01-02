# Debug

Tools that look at a game from outside. They may read every module, and nothing depends on them. Owner: [AE-10](../../docs/programme/statements/AE-10.md).

| File | Does |
|---|---|
| [`pace.ts`](pace.ts) | `Pace` chooses how much is drawn from how long pictures take, and goes back up. Used by Ice Race, Last Bear Standing and Arctic Rescue. Arctic Leap's `sharpness.ts` stays: it reads the time of the graphics card and not that between pictures |
| [`flags.ts`](flags.ts) | `Flags` are switches for what is being tried out, with a box in the menu for each (`panel`) and `?flags=a,b` in the address. A flag is off until somebody switches it on, unless it says `start`. Used by Charge Rage. A flag goes once its trial is decided |
| [`frame-cadence.ts`](frame-cadence.ts) | How evenly pictures come: percentiles, the longest wait, and slowdowns against the picture before. Used by Arctic Leap |
| [`pass-timing.ts`](pass-timing.ts) | Time of the graphics card for each pass, of the processor and until a picture is finished. Bounded, and it never holds up a picture. Used by Arctic Leap; its three passes are still named in the file |
| [`picture.ts`](picture.ts) | `look` counts what a captured picture consists of, `faults` says why it may not be compared: one flat colour, another size, another backend than asked. It does not say whether a picture is good. Used by [`e2e/`](../e2e/README.md) |
