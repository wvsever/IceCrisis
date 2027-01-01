# INT-01: do the five games work on the engine?

**Yes, as far as software drawing can show.** Checked on `main` at `17f46090`, 1 January 2027. Speed and the look on a real graphics card have not been checked.

| Game | Builds, unit tests, starts with WebGPU | Full browser suites ([run](https://github.com/wvsever/IceCrisis/actions/runs/53073330332)) |
|---|---|---|
| Ice Race | Yes | Passed, with the full-HD views |
| Last Ice | Yes | Passed |
| Last Bear Standing | Yes | Passed |
| Arctic Rescue | Yes | Passed |
| Arctic Leap | Yes | Four jobs failed: three checks and one test player had not followed the refactoring. Repaired; see the [register](../registers.md#regressions) |

All of it is drawn by the processor (SwiftShader). The start pictures of all games were looked at in seven rounds between `388fb067` and `17f46090`, and nothing was missing or broken in them.

## Is the architecture true?

| Rule | Finding |
|---|---|
| Games do not import each other | True. 47 such imports at `388fb067`, none at `da11de7f` and later |
| The engine imports no game or factory | True |
| Modules, not a framework | True. `client/` does run a whole game, for the two games on foot; it is optional and nothing in the engine may depend on it |
| Every module uses only what lies below | Six imports are left, in [`known.ts`](../../../arctic-engine/tests/known.ts) |
| No global for light, wind and time | Not yet: `NOW` in `sky/light.ts`, and wind, haze and reflection in `client/`. It works because one world is drawn at a time |
| The engine names no asset | One exception: `ice-floe-a` in `gpu/order.ts` |

**Still double:** the backend check of Ice Race and Last Ice (`e2e/backend.mjs`, 34 long lines in common).

## Left

- Measure each game once on a real graphics card, and look at it there.
- The older acceptance lists stay open until their own conditions are met: [#802](https://github.com/wvsever/IceCrisis/issues/802), [#517](https://github.com/wvsever/IceCrisis/issues/517), [#419](https://github.com/wvsever/IceCrisis/issues/419), [#345](https://github.com/wvsever/IceCrisis/issues/345), [#669](https://github.com/wvsever/IceCrisis/issues/669).
- No faults were planted to test the checks themselves. The owner asked for less checking.
