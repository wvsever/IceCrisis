# Keystone hosting constraints

Keystone has no game engine and is not needed to build or play the game before M4. It is the intended host for the finished static build.

Keystone is behind a VPN. The game is intended for desktop users; mobile is out of scope. Its routing, identity and network configuration are not verified in this repository.

## Requirements
- Bundle and serve scripts, WASM, models, textures, fonts and sounds from approved internal origins. No third-party CDN, analytics, fonts or external requests at runtime.
- Use existing Keystone authentication and authorization where applicable; never bypass access controls or put credentials in the client or public asset repository.
- Render on the player's available GPU through hardware-accelerated browser APIs; Keystone only serves the static build. No server GPU or external rendering service. Verify CSP, WebGL 2, optional validated WebGPU where supported, WASM execution, MIME types, static asset paths and caching on the actual deployment. Do not weaken security policy merely to make rendering work.
- Game selection/menu is isolated from other games. Mount/unmount cleanly; release keyboard, mouse, audio, GPU and physics resources when returning to Keystone.
- Detect unavailable graphics support and display a clear non-blocking error; avoid silent failures.
- Leaderboards are optional after prototype; if implemented, agree score verification, retention, access and privacy. Never trust arbitrary client totals as authoritative.
- Test on approved desktop browsers and representative office hardware connected through VPN. Measure actual download latency and frame performance; establish numerical performance targets only after representative physical-hardware measurements and review. GitHub Free software-rendered CI is not hardware benchmark evidence.

## Open decisions
How Keystone embeds a static web application (page, route or frame); hosting route and who deploys it; supported browser/GPU matrix; whether leaderboard and achievements already exist; license and asset size policy. Resolve before M4. None of these block M0 to M3; supported browsers and hardware should be known by M2, when performance is measured.
