/** What the private test site needs from Cloudflare: the Worker, and the sign-in in front of it. Pure but for the `fetch` that is given. */
export const WORKER = 'bear-left-rally-dev', APP = 'Bear Left Rally DEV';

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type Api = <T>(method: string, path: string, body?: unknown) => Promise<T>;
export interface Worker { id: string; name: string; subdomain: { enabled?: boolean; previews_enabled?: boolean; url?: string } }
interface Rule { email?: { email: string } }
interface Policy { decision: string; include: Rule[]; exclude?: unknown[]; require?: unknown[] }
interface Destination { type: string; worker_id?: string; overrides?: unknown[] }
interface App { id: string; name: string; type: string; destinations?: Destination[]; policies?: Policy[] }

export function cloudflare(account: string, token: string, fetcher: Fetch): Api {
  return async <T>(method: string, path: string, body?: unknown) => {
    const response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const answer = await response.json().catch(() => null) as { success?: boolean; result?: T; errors?: { code: number; message: string }[] } | null;
    if (!response.ok || !answer?.success) throw new Error(`Cloudflare refused ${method} ${path.split('?')[0]}: HTTP ${response.status} ${(answer?.errors ?? []).map((e) => `${e.code} ${e.message}`).join('; ')}`);
    return answer.result as T;
  };
}

/** The addresses that may sign in. Anything that is not plainly an address is an error, so that a slip never opens the site. */
export function testers(text: string): string[] {
  const all = [...new Set(text.split(/[\s,;]+/).filter(Boolean).map((a) => a.toLowerCase()))];
  // Without the value: the log is public.
  if (!all.length || !all.every((a) => /^[^@\s*]+@[^@\s*]+\.[^@\s*]+$/.test(a))) throw new Error('BLR_DEV_TESTERS has to be a list of email addresses, with commas between them');
  return all.sort();
}

async function everyPage<T>(api: Api, path: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= 50; page++) { const some = await api<T[]>('GET', `${path}?per_page=100&page=${page}`); all.push(...some); if (some.length < 100) break; }
  return all;
}

/** Finds the Worker. A new one starts without any address, so it cannot be seen before its sign-in exists. */
export async function ensureWorker(api: Api): Promise<Worker> {
  const find = async () => (await everyPage<Worker>(api, '/workers/workers')).find((w) => w.name === WORKER);
  return await find() ?? await api<Worker>('POST', '/workers/workers', { name: WORKER, subdomain: { enabled: false, previews_enabled: false } });
}

/** Whether exactly these people, and nobody else, get past this application to the whole Worker. */
export function guards(app: App, worker: string, people: readonly string[]): boolean {
  const destination = app.destinations?.length === 1 ? app.destinations[0]! : null, policy = app.policies?.length === 1 ? app.policies[0]! : null;
  if (app.type !== 'self_hosted' || destination?.type !== 'worker' || destination.worker_id !== worker || destination.overrides?.length || policy?.decision !== 'allow') return false;
  const named = policy.include.map((r) => Object.keys(r).length === 1 ? r.email?.email?.toLowerCase() : undefined);
  return named.every((n) => n !== undefined) && [...named].sort().join() === [...people].sort().join();
}

/** Puts the sign-in in front of the Worker, or restores it, and reads it back. */
export async function ensureAccess(api: Api, worker: string, people: readonly string[]): Promise<void> {
  const ours = (await everyPage<App>(api, '/access/apps')).filter((a) => a.destinations?.some((d) => d.type === 'worker' && d.worker_id === worker));
  if (ours.length > 1) throw new Error('More than one Access application covers this Worker. Delete the extra ones in Zero Trust, Access, Applications.');
  let id = ours[0]?.id;
  if (!id || !guards(await api<App>('GET', `/access/apps/${id}`), worker, people)) {
    const wanted = { type: 'self_hosted', name: APP, session_duration: '720h', app_launcher_visible: false, destinations: [{ type: 'worker', worker_id: worker }], policies: [{ name: 'Testers', decision: 'allow', precedence: 1, include: people.map((email) => ({ email: { email } })) }] };
    id = (await api<App>(id ? 'PUT' : 'POST', `/access/apps${id ? `/${id}` : ''}`, wanted)).id;
  }
  if (!guards(await api<App>('GET', `/access/apps/${id}`), worker, people)) throw new Error('The Access application does not say what was asked of it. Nothing was deployed.');
}

/** What a visitor who is not signed in gets. Only Access' own refusal counts as `closed`; `unclear` is an address that does not work yet. */
export function judge(status: number, location: string | null): 'closed' | 'open' | 'unclear' {
  if (status === 401 || status === 403) return 'closed';
  if (status >= 300 && status < 400 && location) { const host = URL.canParse(location) ? new URL(location).hostname : ''; return host.endsWith('.cloudflareaccess.com') ? 'closed' : 'open'; }
  return status >= 200 && status < 400 ? 'open' : 'unclear';
}

/** Asks for every file without signing in. Resolves when all are closed, and throws on the first that is open. */
export async function checkClosed(url: string, paths: readonly string[], fetcher: Fetch, { tries = 24, wait = 5000 } = {}): Promise<void> {
  let left = [...paths];
  for (let n = 1; ; n++) {
    const seen = await Promise.all(left.map(async (path) => {
      try { const r = await fetcher(new URL(path, url).href, { redirect: 'manual' }); await r.body?.cancel(); return [path, judge(r.status, r.headers.get('location')), r.status] as const; } catch { return [path, 'unclear', 0] as const; }
    }));
    const open = seen.filter(([, verdict]) => verdict === 'open'); if (open.length) throw new Error(`Open without signing in: ${open.map(([path, , status]) => `${path} (${status})`).join(', ')}`);
    left = seen.filter(([, verdict]) => verdict === 'unclear').map(([path]) => path); if (!left.length) return;
    if (n >= tries) throw new Error(`No clear answer for ${left.join(', ')}`);
    await new Promise((done) => setTimeout(done, wait));
  }
}
