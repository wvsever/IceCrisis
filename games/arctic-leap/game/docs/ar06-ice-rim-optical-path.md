# AR-06 — intrinsic ice rim optical path (increment 4)

Pinned main: `7dc3a7c4c0602bb9ba245c57b86d40ed7820b545`. #855 merged as `44f9ceb28dc83504446a88f127faf7fa7de75fd5`; all eight workflows passed at its final head `d974a91513399dd39f99b93e5d8d59957348d70f`. [Software graphics run](https://github.com/wvsever/IceCrisis/actions/runs/52933929406). VPT-01E #890 owns environmental checkpoint evidence; no overlapping material PR identified in the open PR titles at inspection.

## Original baseline inspection

Downloaded original native software WebGPU artifact 18316749970 and inspected 480 x 320 PNGs. Receipt binds actual WebGPU, exact head, zero errors and approved floe SHA-256 `6e73074c028490c200841179f54dfd64c49f31850cbf52c806691febb9e78c88`. Powder shading is subtly softer under standard and grazing lighting; the authored floe still has strongly blue sidewalls, dark fracture lines and bright relief. Fixture results are not integrated gameplay or hardware qualification.

| Original PNG | SHA-256 |
| --- | --- |
| pressure-high-4-no-powder-diffusion.png | a080ce655be73df29f22019f8dae06a701443744d15a9337aee710a782f430e4 |
| pressure-high-4.png | f48134e3ff4fe211bf6446d258d7a2b1cfb567fc972f035fee61a2facfd7766e |
| pressure-high-4-grazing-no-powder-diffusion.png | 5f43a6a922aa2343acda5527924b6c7acaa38db5ee6be3443ab3df088be40433 |
| pressure-high-4-grazing.png | ade32bf06bcd3f10bc148654e128950cfd38af01e7bfb5a37a8e281c001fa1aa |
| model-high-6.png | c0769ca29712872d7fb37bb5b927285058f95747a167f3f2eab57255e6e1f685 |

## Scoped optical correction

Existing steep-face absorption and internal frost tint use a path dependent on absolute world depth. Replace the default enabled optics path for valid non-flat geometry with an intrinsic rim-envelope approximation: read local vertex Y extrema once per shared geometry per material owner; estimate a shorter path near either vertical envelope edge and longer toward its centre; convert the local scale through the world matrix; bound the normal-incidence proxy to 0.06–1.5 m. Use Snell's law with ice refractive index 1.31 to approximate the internal direction, with a final 2.5 m cap. The existing Beer–Lambert and extinction helpers, steep-face mask, Fresnel tint and waterline wetness remain. The geometric proxy assumes a floe-local vertical axis and is not actual local slab thickness, measured porosity, back-face tracing, scene-color refraction or transparent rendering. Irregular meshes, disconnected pieces and LODs may differ in their envelopes and require visual review. Degenerate, missing or invalid bounds preserve the legacy path; disabling ice optics retains the previous disabled behavior.

No new texture, draw pass, random stream, geometry mutation or collision/asset change. The same shared TSL material covers both software backends. New per-material uniform inputs and derivative-free arithmetic require actual cost measurement; geometry scanning also adds bounded initialization work proportional to vertex count. No claim of physical GPU memory or timing.

## Verification

Unit tests check local bounds, deterministic read-only behavior, and fallback for flat/missing/nonfinite geometry. Extend the existing actual-backend fixture with matched standard and thin-rim wall ablations (same scale, seed, camera and lighting within each pair); require changed raw pixel hashes and unchanged draw/triangle counts. All previous control pairs remain. The fixture scale is diagnostic only. Candidate CI, original PNG review, matched playable lighting/motion and distance/LOD qualification remain pending. Evaluate saturation, edge visibility and water transitions with AR-05/07 and compare physical-device GPU timing and memory. No real scene transmission or independent acceptance established.
