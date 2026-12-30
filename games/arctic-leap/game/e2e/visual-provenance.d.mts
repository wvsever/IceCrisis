export function verifyCaptureProvenance(evidence: unknown, build: unknown, runtimeAssets: unknown, policy: {
  expectedHead?: string; expectedBackend?: string; requireSoftware: boolean;
}): { schemaVersion: number; status: string; model: { observedGlbSha256: string }; frames: { environment: string }[] };
