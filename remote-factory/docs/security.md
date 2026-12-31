# Proportionate DEV execution security

## Trust model

IceCrisis is a public open-source game under active development. Authorized repository writers, including agents acting through the owner's connected account, are trusted collaborators within the DEV boundary. They are not isolated adversarial tenants. Public readers, forks, unknown actors and request payloads remain untrusted. A shared account is not a distinct security identity.

A push workflow can use YAML from its triggering ref; a main checkout or subsequent diff check does not enforce immutable bootstrap. Existing writer permissions may already permit workflow modification or branch/state changes. Accept this residual trusted-writer risk for non-release development; do not claim server-enforced data-only branches, branch-scoped tokens or isolation unless proven. Use available free branch protections and reviewed PRs where practical, but do not require unavailable path rulesets, separate repositories/principals or an enterprise threat model for DEV. Never weaken existing protections or grant new credentials merely to activate REF.

## Required practical controls

- Accept requests only from the actual IceCrisis repository and approved service-reported repository writer/owner identity; reject forks, unknown actors, forced/deleted refs, malformed or oversized inputs and unexpected request paths. Verify installation identity when service metadata provides it; do not invent missing attribution or require a separate installation ID if the GitHub-authenticated actor and writer authorization are established by a trusted route.
- Data-only request convention: inspect immutable commit and blob, closed schema, allowed paths and revision ancestry. Do not execute request-supplied code, interpolate inputs into shell or accept arbitrary workflows, repos, commands, URLs or refs.
- Use fixed reviewed trusted-main dispatch and pinned workflow mappings, minimum job permissions, read-only rendering/testing jobs where practical, no secrets exposed to request or game code. Keep receipt writes scoped in code; do not claim token-level branch isolation without proof.
- Use bounded operation profiles, concurrency, timeouts, retry limits and runner/artifact budgets; preserve mandatory CI. No paid services, new API keys, production deployments, stage promotion or PRD authority.
- Test ordinary failure cases (invalid actor, schema/path, unsupported operation, wrong revision, duplicate/substituted request and budget excess). Log stable decisions and exact run/revision provenance without credentials. Never test by executing malicious privileged YAML.
- REF-02/03 integrate the minimal live path with REF-04/05 and review actual code before removing the inactive guard. The merged development policy authorizes bounded DEV smoke execution; no extra per-run owner approval or separate production-style activation ceremony. Do not report active until verified. REF-08 validates actual connector-to-artifact operation and records residual gaps.

Production security, existing release guards and owner approval remain unchanged. See [decision record](intake-security-decision.md) and [acceptance](acceptance-criteria.md).
