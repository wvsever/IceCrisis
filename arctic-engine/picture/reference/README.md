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

## Second slice: opaque GGX, sun and environment MIS

Optional roughness/metallic scalars preserve the original 80-byte triangle ABI by occupying
unused vertex w lanes; omitted parameters retain the Lambertian path. GGX uses Schlick
Fresnel, Smith masking, a single-scatter NDF and a 50:50 cosine/NDF sampling mixture with
the complete mixture PDF. Roughness is clamped to 0.045 to avoid singular delta lobes.
This is not a full energy-compensated or transmissive material model.

The optional directional sun contributes linear normal-incidence irradiance through a
visibility ray and evaluated BSDF. It is a delta direction, not a finite solar disk, and is
not included in the environment PDF. Constant sky uses uniform hemisphere next-event
estimation and power-heuristic MIS with the BSDF continuation PDF. The final vertex uses
only explicit environment sampling; emissive geometry is still sampled by BSDF hits alone.
The uniform block grows to 128 bytes, with no change to per-pixel or per-primitive storage.

The existing shader browser harness now includes native-only reference fixtures for a
Lambertian sunlit plane, a shadowed plane, a rough metallic plane, a constant-sky diffuse
plane, reset repeatability, and repeated session disposal. These are analytic diagnostic
fixtures, not factory or game screenshots; software WebGPU does not establish hardware speed.

Remaining limitations: no textures, smooth shading, finite sun disk, area-light MIS,
environment map importance sampling, transmission, ice/water/fur optics, multiple-scattering
energy compensation, denoising, dynamic traversal, GPU BVH construction, PNG export or
gameplay integration. Full material/lighting parity remains a prerequisite for photographic
comparison. No physical-device measurements or matched game imagery are supplied.
