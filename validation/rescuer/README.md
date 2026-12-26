# Rescuer gait candidate refinement

Refs #16. Pinned source: b11f1d73b546cc99f71da94219ef44be16fc57cd. Main: 087212919480c50025f409e3fe9f1801daf06dcc.

Retained idle, walk0, walk1, tense and all B poses exactly. Independently rearticulated walk2/3/4/5 using the existing high-resolution clothing textures and individually transformed legs, followed by localized fabric and alpha-edge repair. Walk3 depicts far-foot contact, walk4 far-foot loading, walk5 near-foot recovery. This is a candidate compositing/rigging correction, not a fully painted redraw. See gait-refinement.json for current hashes and diagnostics; anchor-refinement.json and validation.json are historical. The anchor-detail image is historical.

Both candidate sheets passed the canonical validator. Light/dark and representative desktop/mobile evidence includes accepted developer and cub comparisons. These are simulations, not runtime screenshots. Remaining artistic concerns include some stiffness, hip seams and arm counter-swing; independent artistic review and engine validation required. No promotion to assets.
