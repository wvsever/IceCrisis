// capture.mjs with its page built into a private folder, so previews can run side by side. Same arguments.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capture, parseArguments } from '../capture.mjs';

const dist = await mkdtemp(join(tmpdir(), 'af-page-'));
try { process.exitCode = (await capture({ ...parseArguments(process.argv.slice(2)), dist })).passed ? 0 : 1; }
catch (e) { console.error(e.message); process.exitCode = 1; }
finally { await rm(dist, { recursive: true, force: true }); }
