// Resolves a request for one part of the fixed views of the games. Called by the gateway,
// which has already checked the request; stdin: the request, argument: the commit of main.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readBoundedRequest } from './visual-capture-cli.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const assert = (ok, message) => { if (!ok) throw Error(message); };
const git = (...args) => execFileSync('git', ['--literal-pathspecs', '-C', repo, ...args], { maxBuffer: 1 << 26 });
const baselines = 'docs/programme/baselines/';

/** `read(commit, path)` gives bytes and throws if the file does not exist. */
export function resolveGames(request, main, { read, ancestor }) {
  const { part } = request.parameters, commit = request.baseCommit;
  assert(request.operation === 'games.capture', 'unsupported request');
  assert(/^[0-9a-f]{40}$/.test(commit) && ancestor(commit, main), 'baseCommit is not on main');
  const bytes = read(commit, baselines + 'views.json'), { size, parts } = JSON.parse(bytes);
  assert(/^\d+x\d+$/.test(size) && Object.hasOwn(parts, part) && parts[part].pictures > 0, `no part ${part} at that commit`);
  // What the workflow calls. Before pictures.ts a set could pass without a look at its pictures.
  for (const path of [baselines + 'baseline.mjs', 'arctic-engine/e2e/pictures.ts', parts[part].folder + '/package-lock.json']) read(commit, path);
  return { resolved: { gameCommit: commit, viewsSha256: createHash('sha256').update(bytes).digest('hex') } };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const main = process.argv[2];
    assert(process.argv.length === 3 && /^[0-9a-f]{40}$/.test(main), 'the commit of main is required');
    process.stdout.write(JSON.stringify(resolveGames(readBoundedRequest(), main, {
      read: (commit, path) => git('show', `${commit}:${path}`),
      ancestor: (older, newer) => { try { git('merge-base', '--is-ancestor', older, newer); return true; } catch { return false; } },
    })) + '\n');
  } catch (error) {
    process.stderr.write(String(error.message).slice(0, 512) + '\n');
    process.exitCode = 1;
  }
}
