import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sha256, requireExactHead } from './runtime-evidence.mjs';

// Node-side evidence operations; never imported by the browser fixture.
export function reviewHead() {
  const actual = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8' }).trim();
  const expected = process.env.HEAD_SHA;
  if (process.env.CI && !expected) throw new Error('CI review evidence requires HEAD_SHA');
  if (expected) requireExactHead(expected, actual);
  return actual;
}

export async function reviewAssetSha256(name) {
  if (name !== 'polar-bear-cub.glb' && name !== 'polar-bear-cub.levels') throw new Error('Unexpected PB-10 review asset');
  return sha256(await readFile(new URL('../public/models/' + name, import.meta.url)));
}
