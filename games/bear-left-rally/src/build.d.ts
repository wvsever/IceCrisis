/** Which build this is: the full commit and the time in ISO 8601, UTC. Both are `unstamped` outside a deployment. Filled in by vite.config.ts. */
declare const __BUILD__: { readonly sha: string; readonly time: string };
