/** Node-only support for staged-inventory.test.ts: a staged build on disk, and the Python checks of the visual workflow. */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectStaticBear, staticBearPlugin } from '../static-bear.mjs';
import { sha256 } from '../e2e/runtime-evidence.mjs';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const workflow = () => readFileSync(join(repo, '.github/workflows/arctic-leap-visual-playtesting.yml'), 'utf8');
const commit = 'd'.repeat(40);

/** The real packaging code with the files of this checkout. Registered bears are not
 * in a shallow checkout, so the shipped bear stands in for one. VPT_STAGED_BUILD names
 * a finished `npm run build:dev` directory to check instead. */
export function stagedBuild() {
  const root = mkdtempSync(join(tmpdir(), 'arctic-staged-build-')), dist = join(root, 'dist');
  const write = (path, bytes) => { mkdirSync(dirname(join(dist, path)), { recursive: true }); writeFileSync(join(dist, path), bytes); };
  if (process.env.VPT_STAGED_BUILD) cpSync(process.env.VPT_STAGED_BUILD, dist, { recursive: true });
  else {
    const shipped = 'games/arctic-leap/game/public/models/polar-bear-cub', registered = 'registered/polar-bear-cub';
    const read = (_commit, path) => readFileSync(join(repo, path.replace(registered, shipped)));
    const file = extension => ({ commit, path: registered + extension, sha256: sha256(read(commit, registered + extension)) });
    const selection = selectStaticBear({ stage: 'DEV', commit, gameCommit: commit, read, resolve: () => ({ stage: 'DEV', status: 'VERIFIED_BYTES_ONLY',
      record: { revision: 'c'.repeat(64) }, integrated: { runtime: file('.glb'), dependencies: [file('.levels')] } }) });
    staticBearPlugin(selection).generateBundle.call({ emitFile: ({ fileName, source }) => write(fileName, source) }, {}, {});
    for (const path of ['index.html', 'assets/index-a_B-1.js', 'assets/index-a_B-1.css']) write(path, path);
  }
  return { write, remove: path => rmSync(join(dist, path)), dispose: () => rmSync(root, { recursive: true, force: true }),
    receipt: () => JSON.parse(readFileSync(join(dist, 'build-stage.json'), 'utf8')),
    files: () => readdirSync(dist, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => {
      const full = join(entry.parentPath, entry.name), bytes = readFileSync(full);
      return { path: full.slice(dist.length + 1), bytes: bytes.length, sha256: sha256(bytes) };
    }),
    /** The transfer check exactly as the workflow has it. */
    transfer: () => python(section("python3 - <<'PY' || return 1\n", '\n          PY\n'), root) };
}

/** The provenance version that the comprehensive gate of the workflow selects for this source. */
export const selectedSchema = source => python('import re, sys\ndef require(ok, message):\n    if not ok: raise SystemExit(message)\n' +
  section('          # not from a receipt\'s self-declared version. Never accept a downgrade.\n', '          expected_schema = None\n') +
  '\nprint(pinned_provenance_schema(sys.argv[1]))', repo, source);

function section(from, to) {
  const parts = workflow().split(from);
  if (parts.length !== 2 || !parts[1].includes(to)) throw Error('Workflow check not found: ' + from);
  return parts[1].slice(0, parts[1].indexOf(to)).replace(/^ {10}/gm, '');
}
function python(script, cwd, ...args) {
  const result = spawnSync('python3', ['-I', '-', ...args], { cwd, input: script, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr.trim());
  return result.stdout.trim();
}
