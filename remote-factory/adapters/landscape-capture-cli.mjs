// Resolves a request for one view or a fixed three-view profile of an Arctic Factory landscape. Called by the gateway,
// which has already checked the request; stdin: the request, argument: the commit of main.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readBoundedRequest } from './visual-capture-cli.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const assert = (ok, message) => { if (!ok) throw Error(message); };
const git = (...args) => execFileSync('git', ['--literal-pathspecs', '-C', repo, ...args], { maxBuffer: 1 << 26 });

/** `read(commit, path)` gives bytes and throws if the file does not exist. */
export function resolveLandscape(request, main, { read, ancestor }) {
  const { scene, camera, lighting } = request.parameters, commit = request.baseCommit;
  assert(request.operation === 'landscape.capture' && /^AF-LANDSCAPE-\d{3}$/.test(scene), 'unsupported request');
  assert(/^[0-9a-f]{40}$/.test(commit) && ancestor(commit, main), 'baseCommit is not on main');
  const bytes = read(commit, `arctic-factory/scenes/${scene}.layout.json`), layout = JSON.parse(bytes);
  assert(layout.sceneId === scene, 'layout of another scene');
  let cameras = [camera], batch = false;
  if (camera.endsWith('-review-three')) {
    const registry = JSON.parse(read(commit, 'remote-factory/contracts/operations.json'));
    const profile = registry.operations['landscape.capture'].fixedCameraProfiles?.[camera];
    assert(profile?.scene === scene && Array.isArray(profile.cameras) && profile.cameras.length === 3 &&
      new Set(profile.cameras).size === 3 && profile.cameras.every(id => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)),
      'no fixed camera profile for this scene at that commit');
    cameras = profile.cameras; batch = true;
  }
  for (const id of cameras) assert(layout.cameras.some(c => c.id === id), `no camera ${id} at that commit`);
  assert(layout.lighting.profiles.some(p => p.id === lighting), `no light ${lighting} at that commit`);
  // The public entrances of the Arctic Factory that the workflow calls.
  for (const path of ['scenes/build_landscape.py', 'runtime/capture.mjs', 'tests/check_captures.py']) read(commit, 'arctic-factory/' + path);
  if (request.parameters.backend === 'cycles') {
    const registry = JSON.parse(read(commit, 'remote-factory/contracts/operations.json'));
    const pilot = registry.operations['landscape.capture'].cyclesPreview;
    assert(!batch && pilot?.cameras?.[scene] === camera && pilot.size?.join('x') === '960x540' &&
      pilot.samples === 48 && pilot.seed === 1, 'no CPU Cycles preview for this view at that commit');
    for (const path of ['producer/af_producer/blender_scene.py', 'tests/check_cycles_preview.py']) read(commit, 'arctic-factory/' + path);
  }
  const cases = cameras.map(id => id + '--' + lighting);
  return { resolved: { sceneCommit: commit, layoutSha256: createHash('sha256').update(bytes).digest('hex'),
    ...(batch ? { casesSha256: createHash('sha256').update(cases.join('\n') + '\n').digest('hex') } : {}) } };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const main = process.argv[2];
    assert(process.argv.length === 3 && /^[0-9a-f]{40}$/.test(main), 'the commit of main is required');
    process.stdout.write(JSON.stringify(resolveLandscape(readBoundedRequest(), main, {
      read: (commit, path) => git('show', `${commit}:${path}`),
      ancestor: (older, newer) => { try { git('merge-base', '--is-ancestor', older, newer); return true; } catch { return false; } },
    })) + '\n');
  } catch (error) {
    process.stderr.write(String(error.message).slice(0, 512) + '\n');
    process.exitCode = 1;
  }
}
