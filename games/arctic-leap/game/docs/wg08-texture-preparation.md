# WG-08.6 — Texture preparation

Refs #639. The live WebGL2 scene preparation scans each distinct material once, deduplicates texture identities, preserves existing direct-slot filtering and initializes textures while shaders compile. It yields between groups of at most eight calls; this is a scheduling policy, not a hardware performance target. A single synchronous driver call can still block. Preparation and shader polling stop admitting work when the scene is disposed or the backend is no longer ready.

The report counts distinct textures, successful initTexture calls, cooperative yields, interruption and CPU wall time inside initTexture calls. It does not measure bytes uploaded, GPU completion, geometry uploads, decoded images or peak memory. A new renderer/context generation has no inherited completion state. Three retains authority over GPU allocation and upload. Native WebGPU still prepares through its existing validated first frame; no WebGPU manual upload path or renderer recovery policy is introduced.

Compare exact same asset bytes, camera/quality, backend, and representative hardware with the pre-change baseline before claiming faster loading. Record first-ready elapsed time, preparation CPU time, loading UI responsiveness and equivalent output. Do not equate call counts with physical GPU allocations.
