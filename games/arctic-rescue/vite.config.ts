import { defineConfig } from 'vitest/config';
import { common } from '../common/vite.ts';
import { MODE } from './server/mode.ts';

export default defineConfig({ ...common(MODE), test: { include: ['tests/**/*.test.ts'] } });
