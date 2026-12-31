# Camera

[`shake.ts`](shake.ts) is a jolt that fades, used by Ice Race and Last Ice. The short way round between two headings is `turn` in [`core/angles.ts`](../core/angles.ts). Smoothing is `MathUtils.damp` of Three.js; it needs no copy.

Each game keeps its own camera. "How far is the view clear" is asked by two games in two ways: Last Ice asks the solid boxes of its rules, Arctic Leap asks boxes made for drawing and keeps an anchor above the ice. Joining them would change one of the two and save about twenty lines, so both stay until a third game asks.
