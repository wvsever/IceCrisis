import type { AssetFile } from './runtime-evidence.mjs';
export interface ServedResponse extends AssetFile { type: string; status: number }
export interface ServedWitness { buildInventorySha256: string; responses: readonly ServedResponse[] }
export function servedPath(raw: string, origin: string, type: string): string;
export function verifyServedFile(file: AssetFile | undefined, path: string, status: number, bytes: Uint8Array): void;
export function verifyServedBuild(witness: ServedWitness, build: { digest: string; files: readonly AssetFile[] }): {
  schemaVersion: number; status: string; buildInventorySha256: string; responseCount: number; responses: ServedResponse[]; responseLedgerSha256: string
};
