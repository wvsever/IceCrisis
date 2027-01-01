# PRG-14 — DEV compute reference tracer

Experimental opt-in only. No ordinary renderer, gameplay or factory changes. Native WebGPU
means WGSL compute on the existing renderer's device, not a standardized hardware ray tracing
pipeline. See the [WebGPU specification](https://www.w3.org/TR/webgpu/). WebGL 2 simply keeps
its ordinary raster picture. No vendor extensions, extra devices or paid services.

## First slice

- Snapshot visible static indexed/nonindexed Three meshes in world metres, with a caller-provided
  linear diffuse albedo/emission approximation. Already loaded factory meshes use the same path.
  Skinned, instanced, batched and active morph geometry require a future baked snapshot.
- Deterministic CPU median BVH, contiguous four-triangle leaves, preorder escape links,
  stackless WGSL slab/triangle traversal. CPU build is not GPU acceleration-structure construction.
- Cosine-weighted Lambertian Monte Carlo transport, constant environment radiance,
  emissive surfaces, eight-bounce truncation, seeded subpixel jitter and running linear mean.
  This is a deliberately incomplete diagnostic model, not an unbiased full PBR ground truth.
- Shared NativeCompute allocation/dispatch/compilation; fixed camera/geometry/sky per session,
  explicit reset for same inputs, recreate on changes/loss. No implicit GPU readback.
  Capture is explicit and returns linear float RGBA; callers apply the same picture finish.
- Triangle storage 80 bytes per primitive, node storage 48 bytes per node,
  accumulation 16 bytes/pixel (31.64 MiB at 1080p); explicit capture temporarily doubles image
  storage. CPU build also consumes JS memory; no claims about driver residency.
  Device and shared compute allocation limits apply.

## Integration and research sequence

1. PRG-01: use existing NativeCompute service; coordinate bind-group creation and future
   pass graph integration without introducing another owner or renderer.
2. Reference scene adapter: supply real material/light snapshots including directional sun,
   normal maps, GGX reflection, Fresnel/transmission and environment texture sampling;
   preserve source revision, camera, sky, exposure, seed and sample count. Compare matched
   raster/reference images only after validating material and lighting parity.
3. Add next-event estimation and MIS for environment/area lights, Russian roulette,
   robust offsets for large-world coordinates and explicit variance estimates. Test against
   analytic diffuse and furnace fixtures, then independent offline references.
4. Evaluate GPU LBVH (Morton/radix sort), SAH CPU builds, refit/rebuild, static BLAS
   and dynamic TLAS, instancing and memory/dispatch tradeoffs. Existing CPU BVH is the baseline.
5. PRG-03/04: investigate bounded AO and specular rays with raster depth/normal inputs;
   measure traversal cost and off-screen visibility, retain ordinary raster fallbacks.
6. PRG-13: use matched temporal motion/depth/normal contracts, history rejection and
   spatial filtering. Keep unfiltered accumulated references for comparison.
7. Native browser shader compilation, small deterministic capture (including repeated
   disposal, loss and reset), physical-GPU measurements (build/upload/dispatch ms,
   sample throughput, allocated bytes), and matched game screenshots before any gameplay
   activation. No performance or visual claims without those results.

Current limitations: no textures, roughness, metallic, directional lighting, ice/water/fur
optics, smooth shading, MIS, denoising, dynamic traversal, GPU BVH construction, PNG export
or gameplay integration. No screenshot or physical-device result is supplied by this slice.
