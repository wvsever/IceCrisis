/**
 * Which assets exist, who makes them, at which revision and stage, and which games use them.
 *   node tools/assets/catalogue.mjs list [WORD]   one line for each asset, or those with WORD in the line
 *   node tools/assets/catalogue.mjs show ID       everything about one asset
 *   node tools/assets/catalogue.mjs check         fails when index.json and the inventories disagree
 *   node tools/assets/catalogue.mjs write         makes index.json again from the inventories
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildIndex } from './sources.mjs';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const INDEX = new URL('index.json', import.meta.url);

export const readIndex = () => JSON.parse(readFileSync(INDEX, 'utf8'));

/** One asset. An unknown ID is an error, never an empty answer. */
export function find(index, id) {
  const asset = index.assets.find((a) => a.id === id);
  if (!asset) throw new Error(`${id}: not in the catalogue`);
  return asset;
}

/** What differs between two indexes, one line for each asset. */
export function differences(before, after) {
  const by = (index) => new Map(index.assets.map((a) => [a.id, JSON.stringify(a)])), old = by(before), now = by(after);
  const lines = [...new Set([...old.keys(), ...now.keys()])].filter((id) => old.get(id) !== now.get(id))
    .map((id) => `${id}: ${!old.has(id) ? 'is missing from the index' : !now.has(id) ? 'is no longer in any inventory' : 'differs from its inventory'}`);
  return lines.length || JSON.stringify(before) === JSON.stringify(after) ? lines : ['the order or the form of the index differs'];
}

const line = (a) => {
  const users = [...new Set(a.revisions.flatMap((r) => r.consumers.map((c) => (c.build === 'ordinary' ? c.game : `${c.game} (${c.build})`))))];
  return [a.id.padEnd(20), a.maker.padEnd(15), a.kind.padEnd(9), a.state.padEnd(10), `${a.revisions.length} rev.`, users.join(', ') || '-'].join('  ');
};

function run([command, word]) {
  if (command === 'list') return readIndex().assets.map(line).filter((l) => !word || l.includes(word)).join('\n');
  if (command === 'show' && word) return JSON.stringify(find(readIndex(), word), null, 2);
  if (command === 'write') { const index = buildIndex(ROOT); writeFileSync(INDEX, `${JSON.stringify(index, null, 2)}\n`); return `${index.assets.length} assets written`; }
  if (command === 'check') {
    const index = buildIndex(ROOT), wrong = differences(readIndex(), index);
    if (wrong.length) throw new Error(`${wrong.join('\n')}\nIf the inventories are right, run: node tools/assets/catalogue.mjs write`);
    return `${index.assets.length} assets agree with their inventories`;
  }
  throw new Error('usage: catalogue.mjs list [WORD] | show ID | check | write');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { console.log(run(process.argv.slice(2))); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
