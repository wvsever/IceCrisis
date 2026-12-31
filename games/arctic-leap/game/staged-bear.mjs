// ENV-02: Node/Vite tooling only; never imported by the browser or a release.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import factory from '../../../3d-factory/polar_bear_stages.cjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const { resolveStage, gitReader, sha256 } = factory;
function requireCondition(condition, message) {
  if (!condition) throw new Error('Staged bear: ' + message);
}

// Reject external resources and malformed container framing before local preview.
// This is not a replacement for the Factory glTF structural validator.
export function checkGlb(bytes) {
  requireCondition(Buffer.isBuffer(bytes) && bytes.length >= 20, 'invalid GLB');
  requireCondition(bytes.readUInt32LE(0) === 0x46546c67 && bytes.readUInt32LE(4) === 2 &&
    bytes.readUInt32LE(8) === bytes.length, 'invalid GLB header');
  let offset = 12, document, chunks = 0;
  while (offset < bytes.length) {
    requireCondition(offset + 8 <= bytes.length, 'truncated GLB chunk');
    const size = bytes.readUInt32LE(offset), type = bytes.readUInt32LE(offset + 4);
    offset += 8;
    requireCondition(size > 0 && size % 4 === 0 && offset + size <= bytes.length, 'invalid GLB chunk length');
    if (chunks === 0) {
      requireCondition(type === 0x4e4f534a, 'missing GLB JSON chunk');
      document = JSON.parse(bytes.subarray(offset, offset + size).toString('utf8'));
    } else {
      requireCondition(chunks === 1 && type === 0x004e4942, 'unsupported GLB chunk');
    }
    chunks++;
    offset += size;
  }
  requireCondition(document?.asset?.version === '2.0', 'invalid glTF version');
  // Iterative traversal avoids stack overflow on nested extension objects.
  const queue = [document];
  while (queue.length) {
    const value = queue.pop();
    if (value && typeof value === 'object') {
      requireCondition(!Object.hasOwn(value, 'uri'), 'external or URI-backed GLB resource');
      for (const child of Object.values(value)) queue.push(child);
    }
  }
}

export function selectStagedBear({stage, commit, read, resolve = resolveStage}) {
  requireCondition(stage === 'DEV' || stage === 'TST', 'only DEV or TST may be previewed; PRD is disabled');
  requireCondition(typeof commit === 'string' && /^[a-f0-9]{40}$/.test(commit), 'exact selection commit required');
  const selection = resolve(read, stage, commit);
  requireCondition(selection.stage === stage && selection.status === 'VERIFIED_BYTES_ONLY', 'stage is empty or not byte-verified');
  const ref = selection.integrated.runtime;
  const bytes = read(ref.commit, ref.path);
  requireCondition(Buffer.isBuffer(bytes) && sha256(bytes) === ref.sha256, 'runtime readback hash mismatch');
  checkGlb(bytes);
  const revision = selection.record.revision;
  requireCondition(/^[a-f0-9]{64}$/.test(revision), 'invalid selected revision');
  return {
    stage, commit, revision, runtimeHash: ref.sha256, bytes,
    file: '__staged-bear-' + ref.sha256 + '.glb',
    gameCommit: stage === 'TST' ? selection.record.gameCommit : undefined,
  };
}

export function configuredBear({command, isPreview, drafts, sounds, env = process.env}) {
  const stage = env.ARCTIC_LEAP_BEAR_STAGE;
  const requestedCommit = env.ARCTIC_LEAP_BEAR_COMMIT;
  if (stage === undefined && requestedCommit === undefined) return null;
  requireCondition(command === 'serve' && !isPreview, 'staged assets are local development-server only');
  requireCondition(stage === 'DEV' || stage === 'TST', 'explicit DEV or TST required');
  requireCondition(!drafts.length && !sounds.length, 'remove local drafts before staged selection');
  const commit = requestedCommit ?? execFileSync('git', ['-C',repo,'rev-parse','HEAD'], {encoding:'utf8'}).trim();
  return selectStagedBear({stage,commit,read:gitReader(repo)});
}

export function stagedBearPlugin(selection) {
  return {
    name: 'arctic-leap-staged-bear',
    apply: 'serve',
    configureServer(server) {
      const host = server.config.server.host;
      requireCondition(host === undefined || host === false || ['localhost','127.0.0.1','::1'].includes(host),
        'non-loopback development server is forbidden');
      const endpoint = '/models/' + selection.file;
      server.middlewares.use((request,response,next) => {
        const pathname = (request.url ?? '').split('?')[0];
        if (pathname !== endpoint) return next();
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.statusCode = 405;
          response.end();
          return;
        }
        response.setHeader('Content-Type','model/gltf-binary');
        response.setHeader('Content-Length',selection.bytes.length);
        response.setHeader('Cache-Control','no-store');
        response.end(request.method === 'HEAD' ? undefined : selection.bytes);
      });
    },
    transformIndexHtml(html) {
      const label = 'NON-RELEASE ' + selection.stage + ' bear ' + selection.revision +
        '. Byte-verified preview only; not qualification.' +
        (selection.gameCommit ? ' TST recorded game commit: ' + selection.gameCommit + '.' : '');
      return html.replace('Prototype. The sounds are made by the game.',label);
    },
  };
}
