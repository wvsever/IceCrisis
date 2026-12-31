export function verifyCaptureProvenance(evidence: unknown, build: unknown, runtimeAssets: unknown, policy: {
  expectedHead?: string; expectedBackend?: string; requireSoftware: boolean; expectedPaths?: readonly string[]; expectedSceneIds?: readonly string[];
}): { schemaVersion: number; status: string; model: { observedGlbSha256: string }; frames: { environment: string }[] };
