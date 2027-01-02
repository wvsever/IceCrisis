/**
 * Puts `dist/` on the private test site, as docs/deployment.md describes. For the workflow; it needs CLOUDFLARE_API_TOKEN,
 * CLOUDFLARE_ACCOUNT_ID, BLR_DEV_TESTERS and BUILD_COMMIT. The sign-in is there before the files are, and the address goes off again if it leaks.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { checkClosed, cloudflare, ensureAccess, ensureWorker, testers, WORKER } from './cloudflare.ts';
import type { Worker } from './cloudflare.ts';

const need = (name: string) => { const value = process.env[name]?.trim(); if (!value) throw new Error(`${name} is missing, see docs/deployment.md`); return value; };
const account = need('CLOUDFLARE_ACCOUNT_ID'), token = need('CLOUDFLARE_API_TOKEN'), people = testers(need('BLR_DEV_TESTERS')), commit = need('BUILD_COMMIT');
const here = new URL('.', import.meta.url), dist = new URL('../dist/', here), api = cloudflare(account, token, fetch);

const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.slice(dist.pathname.length).replace(/^\//, '')).filter((f) => f !== '_headers').sort();
if (!files.includes('index.html') || !readFileSync(new URL('index.html', dist), 'utf8').includes(commit)) throw new Error(`dist/ is not a build of ${commit}`);
const source = files.filter((f) => /\.(?:map|ts|blend)$/.test(f)); if (source.length) throw new Error(`Not for the site: ${source.join(', ')}`);
copyFileSync(new URL('_headers', here), new URL('_headers', dist));

const worker = await ensureWorker(api);
await ensureAccess(api, worker.id, people);
console.log('The sign-in is in place');
try {
  execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--config', 'wrangler.jsonc', '--message', commit, '--tag', commit.slice(0, 12)], { cwd: here, stdio: 'inherit' });
  const now = await api<Worker>('GET', `/workers/workers/${worker.id}`), url = now.subdomain.url && (now.subdomain.url.startsWith('http') ? now.subdomain.url : `https://${now.subdomain.url}`);
  if (!url || !now.subdomain.enabled) throw new Error('The Worker has no workers.dev address: open Workers & Pages in the dashboard once and choose a name');
  if (now.subdomain.previews_enabled) throw new Error('Preview addresses are on, they have to be off');
  await checkClosed(url, ['', ...files], fetch);
  const live = (await api<{ deployments: { versions: { percentage: number; version_id: string }[] }[] }>('GET', `/workers/scripts/${WORKER}/deployments`)).deployments[0]?.versions ?? [];
  const version = live.length === 1 && live[0]!.percentage === 100 ? live[0]!.version_id : ''; if (!version) throw new Error('No single version serves the site');
  const made = await api<{ annotations?: Record<string, string> }>('GET', `/workers/workers/${worker.id}/versions/${version}`);
  if (made.annotations?.['workers/message'] !== commit) throw new Error(`The live version ${version} is not of ${commit}`);
  const lines = files.map((f) => { const data = readFileSync(new URL(f, dist)); return `| \`${f}\` | ${data.length} | \`${createHash('sha256').update(data).digest('hex')}\` |`; });
  const receipt = `## Bear Left Rally DEV\n\n- Address: ${url}\n- Commit: \`${commit}\`\n- Cloudflare version: \`${version}\`\n- Without signing in, all ${files.length} files and the page itself are refused. Nobody has signed in or played as part of this check.\n\n| File | Bytes | SHA-256 |\n|---|---|---|\n${lines.join('\n')}\n`;
  console.log(receipt); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, receipt);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `url=${url}\n`);
} catch (error) {
  // Rather no site than an open one.
  if (/^Open without|^Preview addresses/.test((error as Error).message)) { await api('POST', `/workers/scripts/${WORKER}/subdomain`, { enabled: false, previews_enabled: false }); console.error('The address is switched off again'); }
  throw error;
}
