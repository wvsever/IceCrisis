/// <reference path="../../games/common/view/development-content.d.ts" />
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openLand } from 'virtual:development-content';
import { DEVELOPMENT, developmentContent, readContent } from './development-content.ts';

export const content = () => describe('content under review', () => {
  const made: string[] = []; afterEach(() => { delete process.env.DEVELOPMENT_CONTENT; for (const f of made.splice(0)) rmSync(f, { recursive: true, force: true }); });
  const folder = (change: (list: { stage: string; files: { path: string; sha256: string }[] }) => void = () => {}) => {
    const at = mkdtempSync(join(tmpdir(), 'content-')); made.push(at); mkdirSync(join(at, 'module')); mkdirSync(join(at, 'package'));
    const files = [['module/land.js', 'export const openLand = 1;'], ['package/ice.glb', 'ice']].map(([path, text]) => { writeFileSync(join(at, path!), text!); return { path: path!, bytes: text!.length, sha256: createHash('sha256').update(text!).digest('hex') }; }), list = { contentVersion: 1, stage: 'DEV', entry: 'module/land.js', files };
    change(list); writeFileSync(join(at, 'content.json'), JSON.stringify(list)); return at;
  };
  it('is in no ordinary build, whatever the variable says', () => {
    expect(openLand).toBeNull(); process.env.DEVELOPMENT_CONTENT = folder(); const p = developmentContent(); expect(p.config({}, { mode: 'production' })).toBeUndefined();
    expect(p.load(p.resolveId('virtual:development-content')!)).toBe('export const openLand = null;'); const out = mkdtempSync(join(tmpdir(), 'content-')); made.push(out); p.writeBundle({ dir: out }); expect(() => readContent(out)).toThrow();
  });
  it('is asked for by name, and then has to be there', () => {
    expect(() => developmentContent().config({}, { mode: DEVELOPMENT })).toThrow(/DEVELOPMENT_CONTENT/); process.env.DEVELOPMENT_CONTENT = folder(); const p = developmentContent();
    expect(p.config({}, { mode: DEVELOPMENT })!.build.outDir).toBe('dist-development'); expect(p.resolveId('virtual:development-content')).toMatch(/module.land\.js$/);
  });
  it('is refused with a changed byte, a path that leads away or another stage', () => {
    expect(readContent(folder()).files).toHaveLength(2); const changed = folder(); writeFileSync(join(changed, 'package/ice.glb'), 'Ice'); expect(() => readContent(changed)).toThrow(/other bytes/);
    expect(() => readContent(folder((l) => { l.files[1]!.path = 'package/../../x'; }))).toThrow(/odd path/); expect(() => readContent(folder((l) => { l.stage = 'PRD'; }))).toThrow(/not content/);
  });
});
