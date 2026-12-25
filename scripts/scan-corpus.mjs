// Scans local jars and prints which rules match how often.
// node scripts/scan-corpus.mjs [--all] [--without-published] <folder or jar>...
// --all also lists Low and Info in full
// --markdown prints a table with one column per folder, without jar names
// --without-published turns off IOC-001 and IOC-002, to see what the other rules find alone
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

/**
 * subset of ScanResult in src/scan/messages.ts
 * @typedef {{ path: string, kind: string, found: string, from?: string, method: string | null, rule?: string, way?: string[] }} Evidence
 * @typedef {{ id: string, severity: string, count: number, evidence: Evidence[], unreached?: boolean, link?: string }} Finding
 * @typedef {{ classes: number, findings: Finding[] | null, problems: { kind: string, count: number }[] }} ScanResult
 */

const root = fileURLToPath(new URL('..', import.meta.url));

/** @param {string} path @returns {Promise<string[]>} */
async function findJars(path) {
  if ((await stat(path)).isFile()) return [path];
  const entries = await readdir(path, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.jar'))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

// Replaces published.ts and knownHashes.ts in src/scan/rules/. Counts its uses, otherwise a moved file would go
// unnoticed.
const withoutPublished = {
  name: 'without-published',
  used: 0,
  /** @param {string} id */
  load(id) {
    const path = id.replaceAll('\\', '/');
    const isFiles = path.endsWith('/src/scan/rules/knownHashes.ts');
    if (!isFiles && !path.endsWith('/src/scan/rules/published.ts')) return null;
    withoutPublished.used += 1;
    if (isFiles) return 'export const matchKnownFile = () => [];';
    return `export const reports = [];
      export const publishedText = /(?!)/;
      export const findReport = () => null;
      export const matchPublishedClass = () => [];
      export const describeReport = () => '';`;
  },
};

async function loadScan() {
  const outDir = await mkdtemp(join(tmpdir(), 'scan-corpus-'));
  try {
    await build({
      configFile: false,
      root,
      logLevel: 'error',
      plugins: usesPublished ? [] : [withoutPublished],
      build: {
        ssr: true,
        outDir,
        copyPublicDir: false,
        rollupOptions: { input: ['scanJar', 'limits'].map((name) => `src/scan/${name}.ts`) },
      },
    });
    if (!usesPublished && withoutPublished.used < 2) {
      throw new Error('The published marks could not be switched off.');
    }
    const { scanJar } = await import(pathToFileURL(join(outDir, 'scanJar.js')).href);
    const { defaultLimits } = await import(pathToFileURL(join(outDir, 'limits.js')).href);
    /** @param {Blob} file @returns {Promise<ScanResult>} */
    return (file) => scanJar(file, defaultLimits, () => {});
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}

const severities = ['high', 'medium', 'low', 'info'];
const args = process.argv.slice(2);
const showAll = args.includes('--all');
const usesPublished = !args.includes('--without-published');
const sets = await Promise.all(args.filter((arg) => !arg.startsWith('--')).map(findJars));
const jars = sets.flat();
if (jars.length === 0) {
  console.error(
    'Usage: node scripts/scan-corpus.mjs [--all | --markdown] [--without-published] <folder or jar>...',
  );
  process.exit(1);
}
const scan = await loadScan();
if (args.includes('--markdown')) {
  await printMarkdown();
  process.exit();
}

/** @type {Map<string, Record<string, number>>} */
const rules = new Map();
/** @type {Map<string, number>} */
const problems = new Map();
let classes = 0;
let slowest = { ms: 0, jar: '' };
const start = performance.now();
for (const jar of jars) {
  const jarStart = performance.now();
  const result = await scan(new Blob([await readFile(jar)]));
  const ms = Math.round(performance.now() - jarStart);
  if (ms > slowest.ms) slowest = { ms, jar: basename(jar) };
  classes += result.classes;
  for (const { kind } of result.problems) problems.set(kind, (problems.get(kind) ?? 0) + 1);
  if (result.findings === null) console.log(`${basename(jar)}: could not be read`);
  for (const { id, severity, count, evidence, unreached, link } of result.findings ?? []) {
    const row = rules.get(id) ?? {};
    rules.set(id, row);
    row[severity] = (row[severity] ?? 0) + 1;
    if (!showAll && severity !== 'high' && severity !== 'medium') continue;
    const context = `${link ? `, linked by ${link}` : ''}${unreached ? ', not reached' : ''}`;
    console.log(`${basename(jar)}: ${id} ${severity}, ${count} found${context}`);
    for (const { path, method, found, from, rule, way } of evidence.slice(0, 5)) {
      console.log(`    ${rule ?? ''} ${path} ${method ?? ''}: ${found.slice(0, 160)}`);
      if (from) console.log(`        decoded from ${from.slice(0, 160)}`);
      if (way && way.length > 1) console.log(`        through ${way.join(' > ')}`);
    }
  }
}

console.log(
  `\n${jars.length} jars, ${classes} classes, ${Math.round(performance.now() - start)} ms`,
);
console.log(`slowest: ${slowest.jar}, ${slowest.ms} ms`);
console.log(`problems: ${JSON.stringify(Object.fromEntries(problems))}`);
console.log('\nJars per rule and severity:');
console.table(
  Object.fromEntries(
    [...rules]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, row]) => [id, Object.fromEntries(severities.map((s) => [s, row[s] ?? 0]))]),
  ),
);

async function printMarkdown() {
  /** @type {Map<string, Record<string, number>[]>} */
  const table = new Map();
  const classCounts = sets.map(() => 0);
  for (const [column, set] of sets.entries()) {
    for (const jar of set) {
      const result = await scan(new Blob([await readFile(jar)]));
      classCounts[column] = (classCounts[column] ?? 0) + result.classes;
      for (const { id, severity } of result.findings ?? []) {
        /** @type {Record<string, number>[]} */
        const row = table.get(id) ?? sets.map(() => ({}));
        table.set(id, row);
        const cell = row[column] ?? {};
        cell[severity] = (cell[severity] ?? 0) + 1;
      }
    }
  }
  const names = args.filter((arg) => !arg.startsWith('--')).map((path) => basename(path));
  /** @param {(string | number)[]} cells */
  const print = (cells) => console.log(`| ${cells.join(' | ')} |`);
  print(['Rule', ...names]);
  print(['---', ...names.map(() => '---')]);
  print(['Jars', ...sets.map((set) => set.length.toLocaleString('en'))]);
  print(['Classes', ...classCounts.map((count) => count.toLocaleString('en'))]);
  for (const [id, row] of [...table].sort(([a], [b]) => a.localeCompare(b))) {
    const cells = row.map((cell) =>
      severities.flatMap((name) => (cell[name] ? `${cell[name]} ${name}` : [])).join(', '),
    );
    print([id, ...cells.map((cell) => cell || '-')]);
  }
}
