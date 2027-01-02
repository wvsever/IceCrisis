import { describe, expect, it } from 'vitest';
import { checkClosed, cloudflare, ensureAccess, ensureWorker, guards, judge, testers } from '../deploy/cloudflare.ts';

const json = (result: unknown, status = 200) => new Response(JSON.stringify({ success: status < 400, result, errors: status < 400 ? [] : [{ code: 10000, message: 'Authentication error' }] }), { status });
const policy = (...emails: string[]) => ({ decision: 'allow', include: emails.map((email) => ({ email: { email } })) });
const app = (over = {}) => ({ id: 'a', name: 'x', type: 'self_hosted', destinations: [{ type: 'worker', worker_id: 'w' }], policies: [policy('a@b.no')], ...over });

/** A Cloudflare that remembers Workers and applications. */
function fake(apps: ReturnType<typeof app>[] = [], workers: { id: string; name: string }[] = []) {
  const calls: string[] = [];
  const api = cloudflare('acc', 'secret', async (url, init) => {
    const path = new URL(url).pathname.replace('/client/v4/accounts/acc', ''), body = init?.body ? JSON.parse(init.body as string) : undefined; calls.push(`${init?.method} ${path}`);
    if (path === '/workers/workers') { if (init?.method === 'GET') return json(workers); workers.push({ id: 'w', ...body }); return json(workers.at(-1)); }
    if (init?.method === 'POST') { apps.push({ id: 'new', ...body }); return json(apps.at(-1)); }
    const id = path.split('/')[3]; if (!id) return json(apps);
    const at = apps.findIndex((a) => a.id === id); if (init?.method === 'PUT') apps[at] = { id, ...body }; return json(apps[at]);
  });
  return { api, apps, workers, calls };
}

describe('the private test site', () => {
  it('makes a new Worker without an address', async () => {
    const f = fake(); await ensureWorker(f.api); await ensureWorker(f.api);
    expect(f.workers).toEqual([expect.objectContaining({ name: 'bear-left-rally-dev', subdomain: { enabled: false, previews_enabled: false } })]);
  });
  it('puts the sign-in in front of it, and leaves a good one alone', async () => {
    const f = fake(); await ensureAccess(f.api, 'w', ['a@b.no']); expect(guards(f.apps[0]!, 'w', ['a@b.no'])).toBe(true);
    f.calls.length = 0; await ensureAccess(f.api, 'w', ['a@b.no']); expect(f.calls.every((c) => c.startsWith('GET'))).toBe(true);
  });
  it('restores a sign-in that lets others in', async () => {
    const f = fake([app({ policies: [{ decision: 'bypass', include: [{ everyone: {} }] }] })]); await ensureAccess(f.api, 'w', ['a@b.no']);
    expect(f.calls).toContain('PUT /access/apps/a'); expect(guards(f.apps[0]!, 'w', ['a@b.no'])).toBe(true);
  });
  it.each([
    ['another person', { policies: [policy('a@b.no', 'c@d.no')] }], ['everyone', { policies: [{ decision: 'allow', include: [{ everyone: {} }] }] }], ['a second policy', { policies: [policy('a@b.no'), policy('c@d.no')] }],
    ['an open path', { destinations: [{ type: 'worker', worker_id: 'w', overrides: [{ behavior: 'public', path_pattern: '/models/*' }] }] }], ['previews only', { destinations: [{ type: 'preview_worker', worker_id: 'w' }] }], ['another Worker', { destinations: [{ type: 'worker', worker_id: 'v' }] }],
  ])('does not trust a sign-in with %s', (_, over) => expect(guards(app(over) as never, 'w', ['a@b.no'])).toBe(false));
  it('reads the testers, and never takes a pattern for a person', () => {
    expect(testers(' C@d.no, a@b.no\na@b.no')).toEqual(['a@b.no', 'c@d.no']);
    for (const bad of ['', ' ', '*@b.no', '@b.no', 'b.no', 'a@b.no, everyone']) expect(() => testers(bad)).toThrow('BLR_DEV_TESTERS');
  });
  it('tells a closed address from an open one', () => {
    expect(judge(302, 'https://team.cloudflareaccess.com/cdn-cgi/access/login/x')).toBe('closed'); expect(judge(403, null)).toBe('closed');
    expect(judge(200, null)).toBe('open'); expect(judge(307, '/')).toBe('open'); expect(judge(302, 'https://cloudflareaccess.com.example.org/')).toBe('open');
    expect(judge(404, null)).toBe('unclear'); expect(judge(522, null)).toBe('unclear');
  });
  it('fails when one file is open, and waits for an address that is not there yet', async () => {
    const login = () => new Response(null, { status: 302, headers: { location: 'https://team.cloudflareaccess.com/' } });
    await expect(checkClosed('https://x.dev', ['', 'models/a.glb'], async (url) => url.endsWith('.glb') ? new Response('glTF') : login(), { wait: 0 })).rejects.toThrow('models/a.glb (200)');
    let n = 0; await checkClosed('https://x.dev', [''], async () => ++n < 3 ? new Response('', { status: 404 }) : login(), { wait: 0 }); expect(n).toBe(3);
    await expect(checkClosed('https://x.dev', [''], async () => new Response('', { status: 404 }), { tries: 2, wait: 0 })).rejects.toThrow('No clear answer');
  });
  it('says what Cloudflare refused, without the token', async () => {
    const error = await cloudflare('acc', 'secret', async () => json(null, 403))('GET', '/access/apps?page=1').catch((e: Error) => e.message);
    expect(error).toBe('Cloudflare refused GET /access/apps: HTTP 403 10000 Authentication error');
  });
});
