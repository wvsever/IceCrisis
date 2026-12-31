export interface StagedFile { path: string; bytes: number; sha256: string }
export interface StagedReceipt { revision: string; selectionCommit: string; gameCheckoutCommit: string; assets: Record<string, string>; [key: string]: unknown }
export function stagedBuild(): {
  write(path: string, bytes: string): void; remove(path: string): void; dispose(): void;
  receipt(): StagedReceipt; files(): StagedFile[]; transfer(): string;
};
export function selectedSchema(source: string): string;
