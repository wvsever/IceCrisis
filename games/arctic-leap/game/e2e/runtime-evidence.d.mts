/** Node-only helper, used by Playwright and never by the browser bundle. */
export function writeRuntimeEvidence(path: string, evidence: Record<string, unknown>): Promise<void>;
export function sha256(bytes: string | Uint8Array): string;
export function requireExactHead(expected: string, actual: string): void;
export function inventoryDigest(files: readonly { path: string; bytes: number; sha256: string }[]): string;
