import { fileURLToPath } from 'node:url';
import { serve } from '../../../arctic-engine/server/host.ts';
import { MODE } from './mode.ts';

serve('Arctic Rescue', fileURLToPath(new URL(process.argv.includes('--development') ? '../dist-development' : '../dist', import.meta.url)), Number(process.env.PORT ?? 8092), MODE);
