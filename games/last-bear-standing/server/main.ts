import { fileURLToPath } from 'node:url';
import { serve } from '../../common/server/host.ts';
import { MODE } from './mode.ts';

serve('Last Bear Standing', fileURLToPath(new URL('../dist', import.meta.url)), Number(process.env.PORT ?? 8091), MODE);
