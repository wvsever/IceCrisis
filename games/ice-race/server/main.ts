import { fileURLToPath } from 'node:url';
import { serve } from '../../../arctic-engine/server/host.ts';
import { tryOut } from '../src/sim/courses.ts';
import { addresses, MODE } from './mode.ts';

if (process.env.VITE_ICE_RACE_TRIALS) tryOut();
const port = Number(process.env.PORT ?? 8090);
serve('Ice Race', fileURLToPath(new URL(process.argv.includes('--development') ? '../dist-development' : '../dist', import.meta.url)), port, MODE, `Others on the network can use ${addresses().map((a) => `http://${a}:${port}`).join(' or ') || 'this computer\'s address'}\n`);
