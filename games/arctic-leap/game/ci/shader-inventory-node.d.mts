/** Node-only inventory I/O; no Node globals in the strict browser TypeScript project. */
export function readShaderSources(root?: string): Record<string, string>;
export function resolveLocalTarget(path: string, specifier: string): string;
export function isInventoryEntry(url: string): boolean;
export function writeInventory(report: import('./shader-inventory').ShaderInventory): void;
