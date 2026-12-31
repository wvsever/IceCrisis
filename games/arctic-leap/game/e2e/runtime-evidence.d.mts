/** Node-only helper, used by Playwright and never by the browser bundle. */
export interface AssetFile { path: string; bytes: number; sha256: string }
export interface AssetReceipt extends AssetFile { status: number; error?: string }
export interface AssetWitness { expectedPaths: readonly string[]; expectedSceneIds?: readonly string[]; sessions: readonly (readonly AssetReceipt[])[] }
export function writeRuntimeEvidence(path: string, evidence: Record<string, unknown>, assetWitness?: AssetWitness, staged?: 'DEV' | 'TST'): Promise<void>;
export function verifyAssetReceipts(expectedPaths: readonly string[], receipts: readonly AssetReceipt[], files: readonly AssetFile[]): { count: number; digest: string; files: AssetFile[] };
export function sha256(bytes: string | Uint8Array): string;
export function requireExactHead(expected: string, actual: string): void;
export function inventoryDigest(files: readonly { path: string; bytes: number; sha256: string }[]): string;

export function captureBuildInventory(expected: string, staged?: 'DEV' | 'TST'): Promise<{ status: 'hashed-static-build'; commit: string; digest: string; files: AssetFile[] }>;
