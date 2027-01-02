/** A server for checks only: `node e2e/at.ts SEED SECONDS [--mission=whiteout]`. Computer bears play the real match up to that second before anyone sees it, and go on after it. */
import { fileURLToPath } from 'node:url';
import { serve } from '../../../arctic-engine/server/host.ts';
import { MODE } from '../server/mode.ts';

const words = process.argv.slice(2), [seed = 1, seconds = 60] = words.filter((w) => !w.startsWith('--')).map(Number);
serve('Arctic Rescue (check)', fileURLToPath(new URL(words.includes('--development') ? '../dist-development' : '../dist', import.meta.url)), Number(process.env.PORT ?? 8099), {
  ...MODE, start(_, bots, __, setup) { const match = MODE.start(seed, bots.map(() => true), seed, { ...setup, course: words.find((w) => w.startsWith('--mission='))?.slice(10) ?? setup.course }); while (match.tick < seconds * 60 && !match.over) match.step(bots.map(() => 0)); return match; },
});
