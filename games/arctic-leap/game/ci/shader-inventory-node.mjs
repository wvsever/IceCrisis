import { readdirSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceExtension = /\.(?:[cm]?[jt]sx?|glsl|vert|frag|wgsl)$/i;
/** Read the complete source tree without following symlinks or including build output. */
export function readShaderSources(root = fileURLToPath(new URL('../src/', import.meta.url))) {
  const sources = Object.create(null);
  function visit(relative) {
    for (const entry of readdirSync(resolve(root, relative), { withFileTypes: true })) {
      const path = posix.join(relative, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && sourceExtension.test(entry.name)) sources[path] = readFileSync(resolve(root, path), 'utf8');
      else if (entry.isSymbolicLink()) throw Error('Unscanned symbolic link: ' + path);
    }
  }
  visit('');
  return sources;
}

export function resolveLocalTarget(path, specifier) {
  return posix.normalize(posix.join(posix.dirname(path), specifier));
}

export function isInventoryEntry(url) {
  return Boolean(process.argv[1] && resolve(process.argv[1]) === fileURLToPath(url));
}

export function writeInventory(report) {
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
