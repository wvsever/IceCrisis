import { fileURLToPath } from 'node:url';
import { serve } from '../../../arctic-engine/server/host.ts';
import { MODE } from './mode.ts';

serve('Last Bear Standing', fileURLToPath(new URL(process.argv.includes('--development') ? '../dist-development' : '../dist', import.meta.url)), Number(process.env.PORT ?? 8091), MODE);
