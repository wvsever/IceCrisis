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

// Explicit review-only selection, independent of the normal local preview
// (which regenerates derivatives). Use the same immutable pair as ENV-03.
// Dynamically import Factory tooling only when requested: ordinary sparse CI
// does not need the DEV source objects or an expanded checkout.
export async function reviewBearSelection(head, env = process.env) {
  const stage = env.PB10_BEAR_STAGE, commit = env.PB10_BEAR_COMMIT, revision = env.PB10_BEAR_REVISION;
  if (stage === undefined && commit === undefined && revision === undefined) {
    return { identity: { stage: 'legacy-approved', selectionCommit: head, revision: null }, plugins: [],
      assetSha256: reviewAssetSha256 };
  }
  if (stage !== 'DEV' || !/^[a-f0-9]{40}$/.test(commit ?? '') ||
      !/^[a-f0-9]{64}$/.test(revision ?? '')) {
    throw Error('PB-10 requires explicit DEV stage, exact selection commit and expected revision');
  }
  if (env.ARCTIC_LEAP_BEAR_STAGE !== undefined || env.ARCTIC_LEAP_BEAR_COMMIT !== undefined) {
    throw Error('PB-10 cannot mix staged review and local preview selection');
  }
  const { selectStaticBear } = await import('../static-bear.mjs');
  const { default: factory } = await import('../../../../3d-factory/polar_bear_stages.cjs');
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const selected = selectStaticBear({ stage, commit, gameCommit: head, read: factory.gitReader(root) });
  if (selected.receipt.revision !== revision) throw Error('PB-10 DEV revision mismatch');
  const files = new Map(['polar-bear-cub.glb', 'polar-bear-cub.levels'].map(name =>
    [name, selected.files.get('models/' + name)]));
  const assetSha256 = async name => {
    const bytes = files.get(name);
    if (!bytes) throw Error('Unexpected PB-10 DEV asset');
    const digest = sha256(bytes);
    if (digest !== selected.receipt.assets['models/' + name]) throw Error('PB-10 DEV bytes mismatch');
    return digest;
  };
  for (const name of files.keys()) await assetSha256(name);
  const plugin = {
    name: 'pb10-immutable-dev-review',
    configureServer(server) {
      if (server.config.server.host !== '127.0.0.1') throw Error('PB-10 DEV requires loopback');
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? '').split('?')[0];
        if (!path.startsWith('/models/')) return next();
        const name = path.slice('/models/'.length), bytes = files.get(name);
        // No public model fallback in this isolated fixture.
        if (!bytes || !['GET','HEAD'].includes(request.method)) {
          response.statusCode = bytes ? 405 : 404;
          response.end();
          return;
        }
        response.setHeader('Content-Type', name.endsWith('.glb') ? 'model/gltf-binary' : 'application/octet-stream');
        response.setHeader('Content-Length', bytes.length);
        response.setHeader('Cache-Control', 'no-store');
        response.end(request.method === 'HEAD' ? undefined : bytes);
      });
    },
  };
  return { identity: { stage, selectionCommit: commit, revision }, plugins: [plugin], assetSha256 };
}


// Verify the actual loopback responses at the Playwright routing boundary,
// before forwarding those same bytes to Chromium. CDP's response-body cache
// can evict large GLBs during navigation or successive review sessions.
export async function loadReviewAssets(page, fixtureUrl, selection) {
  const origin = new URL(fixtureUrl).origin;
  const names = ['polar-bear-cub.glb', 'polar-bear-cub.levels'];
  const urls = names.map(name => origin + '/models/' + name);
  const expected = new Map(await Promise.all(names.map(async (name, i) =>
    [urls[i], { name, sha256: await selection.assetSha256(name) }])));
  const seen = new Map();
  const match = url => expected.has(url.href);
  let rejectTransport;
  const failure = new Promise((_, reject) => { rejectTransport = reject; });
  const handler = async route => {
    const request = route.request(), url = request.url(), entry = expected.get(url);
    let response;
    try {
      if (!entry || request.method() !== 'GET' || request.redirectedFrom() || seen.has(url))
        throw Error('Unexpected or duplicate PB-10 model request: ' + url);
      seen.set(url, null);
      response = await route.fetch({ maxRedirects: 0, timeout: 30_000 });
      if (response.status() !== 200 || response.url() !== url)
        throw Error('PB-10 model response status or origin mismatch: ' + url);
      const body = await response.body(), digest = sha256(body);
      if (digest !== entry.sha256) throw Error('PB-10 model response digest mismatch: ' + entry.name);
      const headers = response.headers();
      delete headers['content-encoding'];
      delete headers['content-length'];
      delete headers['transfer-encoding'];
      seen.set(url, { name: entry.name, bytes: body.length, sha256: digest });
      await route.fulfill({ status: response.status(), headers, body });
    } catch (error) {
      rejectTransport(error);
      await route.abort().catch(() => {});
    } finally { if (response) await response.dispose(); }
  };
  await page.route(match, handler);
  try {
    const delivered = urls.map(url => page.waitForResponse(r => r.url() === url, { timeout: 120_000 }));
    const [, ...responses] = await Promise.race([
      Promise.all([page.goto(fixtureUrl), ...delivered]), failure,
    ]);
    return responses.map((response, i) => {
      const receipt = seen.get(urls[i]);
      if (response.status() !== 200 || !receipt)
        throw Error('PB-10 verified model response not delivered: ' + names[i]);
      return receipt;
    });
  } finally { await page.unroute(match, handler); }
}
