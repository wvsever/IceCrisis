import { defineConfig } from 'vite';
export default defineConfig({ base: '/', publicDir: false, resolve: { dedupe: ['three'] }, server: { fs: { allow: ['../..'] } }, build: { target: 'es2022', outDir: 'dist', chunkSizeWarningLimit: 2000 } });
