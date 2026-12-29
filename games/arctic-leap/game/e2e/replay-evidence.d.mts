export function firstMismatch(a: unknown, b: unknown, path?: string): string | null;
export function compareBackendEvidence(webgl: unknown, webgpu: unknown, scenario: 'catch' | 'recovery'): {
  schema: number; scenario: 'catch' | 'recovery'; disposition: string; commit: string; buildDigest: string;
  seed: number; quality: string; ticks: number; backends: string[]; limitations: string[];
};
