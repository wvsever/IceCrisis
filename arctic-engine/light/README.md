# light

Shadows of the sun. Used by Arctic Leap, Ice Race and the games on foot. Choose by the kind of scene; no game needs all of them.

| Scene | Method | What it does |
|---|---|---|
| A small arena, or a view that follows one figure | [`stable-sun-shadow.ts`](stable-sun-shadow.ts) | Moves the light in whole points of the shadow map, as the sun sees it, so edges do not crawl. Works on any `DirectionalLight`. With `null` for its filter it leaves the softness to the weather |
| The same, with a wide flat ground that shows every edge | add [`sun-shadow-filter.ts`](sun-shadow-filter.ts) | Edges that are sharp where something stands and softer further away, for materials with `SOFT_SHADOW` in `userData` |
| A long landscape of which most stands still | [`still.ts`](still.ts) with [`kept.ts`](kept.ts) | One map for the whole course, drawn once, and a fine one around the player that is copied from what was drawn before. Also how much of the sky the ground sees (`openness`) |
| An indoor level with many lamps | not here yet | Last Ice has its own |

**Every other shadow** of a game that opens with [`gpu/renderer.ts`](../gpu/renderer.ts) gets the soft edge of [`gpu/shadow-filter.ts`](../gpu/shadow-filter.ts): the picture of three.js's own filter for less work.

**What throws the shadow** need not be what is seen. [`shadow-shape.ts`](shadow-shape.ts) joins the parts of a thing into one shape of corners only, with no more triangles than a shadow map can tell apart. Put it on the layer `SHADE`, turn that layer on for the camera of the lamp, and let the parts themselves throw none. Ice Race does so with its boats: 5 draws in place of 21.

**On WebGL 2** the filter compares at five fixed places everywhere, and the fine map of the long landscape is drawn anew in each picture.

**Lamps** of Ice Race stay in Ice Race: no other game uses them.

**Still to do:** `openness` and `show` in `still.ts` keep the course that is shown in the module, so there is one at a time. The size of the land in `LAND` and the width of a course are those of Ice Race. `SunShadow` still reaches into the `ShadowNode` of Three.js to draw its own map.
