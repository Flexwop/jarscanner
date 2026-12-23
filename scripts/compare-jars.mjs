// Compares two jars like /compare/ does and prints the numbers.
// node scripts/compare-jars.mjs [--all] <first.jar> <second.jar>
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

/**
 * subset of src/scan/compare/protocol.ts
 * @typedef {{ id: string, was: string | null, newPlaces: number, places: { path: string, found: string }[] }} FindingChange
 * @typedef {{ findings: FindingChange[], classes: Record<string, number>, files: Record<string, number>, same: object, initialisers: number, starts: object[], addresses: { items: { address: string }[], total: number }, texts: number }} Difference
 * @typedef {{ results: { findings: { id: string, severity: string }[] | null }[], isSame: boolean, difference: Difference | null }} CompareResult
 * @typedef {{ change: string, path: string, parts?: string[], members?: { change: string, name: string }[] }} Changed
 */

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const [first, second] = args.filter((arg) => !arg.startsWith('--'));
if (!first || !second) {
  console.error('Usage: node scripts/compare-jars.mjs [--all] <first.jar> <second.jar>');
  process.exit(1);
}

async function loadHandler() {
  const outDir = await mkdtemp(join(tmpdir(), 'compare-jars-'));
  try {
    const input = 'src/scan/handleRequest.ts';
    await build({
      ...{ configFile: false, root, logLevel: 'error' },
      build: { ssr: true, outDir, copyPublicDir: false, rollupOptions: { input } },
    });
    return await import(pathToFileURL(join(outDir, 'handleRequest.js')).href);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}

const { createHandler } = await loadHandler();
/** @type {any} */
let last;
const handle = createHandler((/** @type {unknown} */ message) => (last = message));
const files = await Promise.all(
  [first, second].map(async (path) => new File([await readFile(path)], basename(path))),
);
const start = performance.now();
await handle({ type: 'compare', files });
const ms = Math.round(performance.now() - start);
if (last.type !== 'compared') throw new Error(JSON.stringify(last));
/** @type {CompareResult} */
const { results, isSame, difference } = last.result;
console.log(`${basename(first)} -> ${basename(second)}, ${ms} ms`);
if (isSame) console.log('the same file');
if (difference) {
  const { findings, addresses, ...counts } = difference;
  const severities = new Map(results[1]?.findings?.map(({ id, severity }) => [id, severity]));
  for (const { id, was, newPlaces, places } of findings) {
    if (was && newPlaces === 0) continue;
    const state = was ? `, ${was} before` : ', new';
    console.log(`  ${id} ${severities.get(id)}${state}, ${newPlaces} new places`);
    for (const { path, found } of places.slice(0, 3)) console.log(`      ${path}: ${found}`);
  }
  const { classes, files: other, same, initialisers, starts, texts } = counts;
  console.log(`  classes ${JSON.stringify(classes)}, files ${JSON.stringify(other)}`);
  console.log(`  same ${JSON.stringify(same)}, initialisers ${initialisers}, texts ${texts}`);
  console.log(`  addresses ${addresses.total}, starts ${JSON.stringify(starts)}`);
  if (args.includes('--all')) await printAll();
}

async function printAll() {
  const lists = [{ type: 'changed-classes', filter: 'main' }, { type: 'changed-files' }];
  for (const question of lists) {
    for (let from = 0, total = 1; from < total; from += 100) {
      await handle({ type: 'contents', id: 1, question: { ...question, query: '', from } });
      total = last.reply.total;
      /** @type {Changed[]} */
      const items = last.reply.items;
      for (const { change, path, parts = [], members = [] } of items) {
        const what = [...parts, ...members.map((member) => `${member.change} ${member.name}`)];
        console.log(`  ${change} ${path}: ${what.join(', ')}`);
      }
    }
  }
}
