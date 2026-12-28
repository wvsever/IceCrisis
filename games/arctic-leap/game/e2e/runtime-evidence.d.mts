/** Node-only helper, used by Playwright and never by the browser bundle. */
export function writeRuntimeEvidence(path: string, evidence: Record<string, unknown>): Promise<void>;
