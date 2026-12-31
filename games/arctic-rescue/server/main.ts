import { fileURLToPath } from 'node:url';
import { serve } from '../../common/server/host.ts';
import { MODE } from './mode.ts';

serve('Arctic Rescue', fileURLToPath(new URL('../dist', import.meta.url)), Number(process.env.PORT ?? 8092), MODE);
