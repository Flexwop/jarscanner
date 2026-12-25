// Scans jars from the command line with the same rules as the site. Nothing is run or uploaded.
// npm run scan -- [--json] [--fail-on high|medium|never] <folder or jar>...
// Ends with 0 if nothing at or above the level matched, 1 if something did, 2 if a file could
// not be checked. The level is high if you do not give one.
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

/**
 * subset of ScanResult in src/scan/messages.ts
 * @typedef {{ id: string, severity: string, count: number, evidence: { path: string, found: string }[] }} Finding
 * @typedef {{ findings: Finding[] | null }} ScanResult
 */

const root = fileURLToPath(new URL('..', import.meta.url));
const usage = 'Usage: npm run scan -- [--json] [--fail-on high|medium|never] <folder or jar>...';
/** @type {Record<string, string[]>} */
const failing = { high: ['high'], medium: ['high', 'medium'], never: [] };

/** @param {string} message @returns {never} */
function stop(message) {
  console.error(message);
  process.exit(2);
}

const { values, positionals } = parseArgs({
  options: {
    json: { type: 'boolean', default: false },
    'fail-on': { type: 'string', default: 'high' },
  },
  allowPositionals: true,
});
const failOn = values['fail-on'];
const levels = (Object.hasOwn(failing, failOn) && failing[failOn]) || stop(usage);
if (positionals.length === 0) stop(usage);

/** @param {string} path @returns {Promise<string[]>} */
async function findJars(path) {
  if ((await stat(path)).isFile()) return [path];
  const entries = await readdir(path, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.jar'))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

async function load() {
  const outDir = await mkdtemp(join(tmpdir(), 'jar-scan-'));
  const inputs = {
    scanJar: 'src/scan/scanJar.ts',
    limits: 'src/scan/limits.ts',
    catalogue: 'src/scan/rules/catalogue/index.ts',
    displayText: 'src/pages/scanner/displayText.ts',
  };
  try {
    await build({
      configFile: false,
      root,
      logLevel: 'error',
      build: { ssr: true, outDir, copyPublicDir: false, rollupOptions: { input: inputs } },
    });
    /** @param {string} name */
    const module = (name) => import(pathToFileURL(join(outDir, `${name}.js`)).href);
    const { scanJar } = await module('scanJar');
    const { defaultLimits } = await module('limits');
    const { findIndicator } = await module('catalogue');
    const { displayText } = await module('displayText');
    return {
      /** @param {Blob} file @returns {Promise<ScanResult>} */
      scan: (file) => scanJar(file, defaultLimits, () => {}),
      /** @param {string} id @returns {string} */
      title: (id) => findIndicator(id)?.title ?? id,
      // names and texts of a jar can hold control characters of the terminal
      /** @param {string} text @returns {string} */
      show: (text) => displayText(text),
    };
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}

const jars = (
  await Promise.all(positionals.map(findJars)).catch((error) => stop(error.message))
).flat();
if (jars.length === 0) stop('No jar found.');
const { scan, title, show } = await load();

const reports = [];
let matched = false;
let unread = false;
for (const jar of jars) {
  const findings = await readFile(jar)
    .then((bytes) => scan(new Blob([bytes])))
    .then((result) => result.findings)
    .catch(() => null);
  unread ||= findings === null;
  matched ||= (findings ?? []).some(({ severity }) => levels.includes(severity));
  if (values.json) {
    reports.push({ file: jar, findings });
    continue;
  }
  console.log(`\n${show(jar)}`);
  if (findings === null) console.log('  Could not be read, so nothing was checked.');
  else if (findings.length === 0) console.log('  No rule matched. This is no proof of anything.');
  for (const { id, severity, evidence } of findings ?? []) {
    console.log(`  ${severity.toUpperCase().padEnd(6)} ${id.padEnd(11)} ${title(id)}`);
    const first = evidence.find(({ found }) => found !== '');
    if (first && (severity === 'high' || severity === 'medium')) {
      console.log(`         ${show(first.found.slice(0, 120))}  (${show(first.path)})`);
    }
  }
}
if (values.json) console.log(JSON.stringify(reports, null, 2));
process.exitCode = matched ? 1 : unread ? 2 : 0;
