/** Takes a picture for a comparison, and refuses one that shows nothing. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { faults, look, type Asked, type Look } from '../debug/picture.ts';

/** As much of a Playwright page as is used here. */
interface Reader { evaluate(run: string): Promise<unknown> }

/** The size of a PNG and what it consists of. Any page will do, as it only reads the picture. It asks for no address, so rules of a page about those do not matter. */
export const measure = (page: Reader, png: Buffer) => page.evaluate(`(async (look, png) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return { width: i.width, height: i.height, ...look(c.getImageData(0, 0, i.width, i.height)) }; })(${look}, '${png.toString('base64')}')`) as Promise<Look & { width: number; height: number }>;

/** What is wrong with a picture that `backend` really drew, in words. Nothing means that it may be compared. */
export const examine = async (page: Reader, png: Buffer, backend: string | null, asked: Asked) => faults({ ...await measure(page, png), backend }, asked);

export const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** The commit in a folder, and whether files there or at the other paths differ from it. */
export function revision(folder = '.', ...paths: string[]) {
  const git = (...a: string[]) => execFileSync('git', ['-C', folder, ...a], { encoding: 'utf8' }).trim();
  return { commit: git('rev-parse', 'HEAD'), changed: git('status', '--porcelain', '--', '.', ...paths) !== '' };
}
