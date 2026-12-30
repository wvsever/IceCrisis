/** Narrow declarations for the Node-only capture IO boundary; no browser import. */
export function mkdir(path: string, options: { recursive: boolean }): Promise<string | undefined>;
export function readFile(path: URL): Promise<Uint8Array>;
export function readFile(path: URL, encoding: 'utf8'): Promise<string>;
export function writeFile(path: string, data: string | Uint8Array, options?: { flag: 'wx' }): Promise<void>;
export function join(...parts: string[]): string;
export const environment: Readonly<Record<string, string | undefined>>;
export function checkoutHead(): string;
export function resolveCaptureStage(stage: 'DEV' | 'TST', selectionCommit: string, gameCommit: string): Promise<unknown>;

export function captureWorkerResources(): { rssBytes: number; lifetimePeakRssBytes: number; userCpuMicros: number; systemCpuMicros: number };
