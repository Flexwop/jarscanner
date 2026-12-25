// Checks dist/ after `npm run build`.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const initialJsBudget = 75 * 1024;
// per page and per lazy chunk
const lazyJsBudget = 30 * 1024;
const workerJsBudget = 80 * 1024;
// the list of all rules with their texts, it grows with every rule
const rulesPageBudget = 45 * 1024;

/** @type {string[]} */
const failures = [];
/** @param {boolean} ok @param {string} message */
function check(ok, message) {
  if (!ok) failures.push(message);
}

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

/** @param {string} path */
const read = (path) => readFileSync(path, 'utf8');

/** @param {string} source @param {RegExp} pattern */
function all(source, pattern) {
  return [...source.matchAll(pattern)].map((m) => m[1] ?? '');
}

// the only absolute URL allowed in the pages
const config = read(join(root, 'src/config.ts'));
const siteUrl = /\burl:\s*'([^']+)'/.exec(config)?.[1];
if (!siteUrl) throw new Error('Could not read site.url from src/config.ts');

const required = [
  'index.html',
  'compare/index.html',
  'rules/index.html',
  'how-it-works/index.html',
  'changes/index.html',
  'virustotal-key/index.html',
  'privacy/index.html',
  '404.html',
  'sw.js',
  'site.webmanifest',
  'sitemap.xml',
  'robots.txt',
  '.well-known/security.txt',
];
for (const file of required) check(existsSync(join(dist, file)), `missing dist/${file}`);
check(!existsSync(join(root, 'dist-server')), 'dist-server/ should have been removed');
if (failures.length > 0) report();

const files = walk(dist);
const htmlFiles = files.filter((file) => file.endsWith('.html'));
const sitemap = read(join(dist, 'sitemap.xml'));
const sitemapLocs = all(sitemap, /<loc>([^<]+)<\/loc>/g);
const pagePaths = sitemapLocs.map((loc) => loc.slice(siteUrl.length));

/** @type {Map<string, string>} */
const titles = new Map();
/** @type {string[]} */
const canonicals = [];

for (const file of htmlFiles) {
  const name = relative(dist, file);
  const html = read(file);

  const titleTags = all(html, /<title>([^<]*)<\/title>/g);
  check(titleTags.length === 1, `${name}: expected one <title>, found ${titleTags.length}`);
  const title = titleTags[0] ?? '';
  check(!titles.has(title), `${name}: title "${title}" also used by ${titles.get(title)}`);
  titles.set(title, name);

  const descriptions = all(html, /<meta name="description" content="([^"]*)"/g);
  check(
    descriptions.length === 1,
    `${name}: expected one meta description, found ${descriptions.length}`,
  );

  const appStart = html.indexOf('<div id="root">');
  const appEnd = html.lastIndexOf('</body>');
  const app = appStart === -1 ? '' : html.slice(appStart, appEnd);
  const h1 = /<h1[^>]*>([^<]+)<\/h1>/.exec(app)?.[1]?.trim();
  check(Boolean(h1), `${name}: no <h1> text inside #root`);

  const ids = all(app, /\sid="([^"]+)"/g);
  const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
  check(
    duplicateIds.length === 0,
    `${name}: duplicate id(s) ${[...new Set(duplicateIds)].join(', ')}`,
  );

  // The CSP blocks inline scripts. React emits one for a deferred Suspense boundary, and then the
  // page stays in a hidden <div>.
  check(!/<script(?![^>]*\ssrc=)[^>]*>/.test(html), `${name}: has an inline <script>`);
  check(!/<style[\s>]/.test(html), `${name}: has a <style> element`);
  check(!app.includes('<div hidden'), `${name}: part of the page is hidden until a script runs`);

  for (const href of all(
    html,
    /<link\s+rel="(?:preload|modulepreload|stylesheet)"[^>]*\shref="\/([^"]+)"/g,
  )) {
    check(existsSync(join(dist, href)), `${name}: links /${href}, which is not in dist/`);
  }

  const nav = all(app, /<nav aria-label="(?:Pages|More pages)">([\s\S]*?)<\/nav>/g).join('');
  for (const path of pagePaths) {
    check(nav.includes(`href="${path}"`), `${name}: no navigation has a link to ${path}`);
  }

  const canonical = all(html, /<link rel="canonical" href="([^"]+)"/g);
  if (name === '404.html') {
    check(html.includes('<meta name="robots" content="noindex"'), '404.html: missing noindex');
    check(canonical.length === 0, '404.html: should have no canonical link');
  } else {
    check(canonical.length === 1, `${name}: expected one canonical link`);
    canonicals.push(...canonical);
  }

  // Nothing the browser fetches by itself may leave site.url. Plain <a href> links are fine.
  const fetched = [
    ...all(html, /\s(?:src|srcset|action|content)="(https?:\/\/[^"]+)"/g),
    ...all(html, /<link\b[^>]*\shref="(https?:\/\/[^"]+)"/g),
  ];
  for (const url of fetched) {
    check(url.startsWith(siteUrl), `${name}: loads a resource from outside site.url: ${url}`);
  }
}

check(
  JSON.stringify([...canonicals].sort()) === JSON.stringify([...sitemapLocs].sort()),
  `canonical URLs ${JSON.stringify(canonicals)} differ from sitemap ${JSON.stringify(sitemapLocs)}`,
);
check(!sitemap.includes('404'), 'sitemap.xml lists the 404 page');

for (const file of files.filter((f) => f.endsWith('.css'))) {
  check(!/https?:\/\//.test(read(file)), `${relative(dist, file)}: contains an absolute URL`);
}

/**
 * entry + modulepreloads
 * @param {string} html
 */
function pageScripts(html) {
  return [
    ...all(html, /<script type="module"[^>]*src="([^"]+)"/g),
    ...all(html, /<link rel="modulepreload"[^>]*href="([^"]+)"/g),
  ];
}

const homeScripts = pageScripts(read(join(dist, 'index.html')));
const initialBytes = homeScripts.reduce(
  (sum, src) => sum + gzipSync(readFileSync(join(dist, src))).length,
  0,
);
check(
  initialBytes <= initialJsBudget,
  `initial JS is ${(initialBytes / 1024).toFixed(1)} kB gzip (budget ${initialJsBudget / 1024} kB)`,
);

/** @type {string[]} */
const pageSizes = [];
const pageLoaded = new Set(homeScripts);
for (const path of pagePaths.filter((p) => p !== '/')) {
  const own = pageScripts(read(join(dist, path, 'index.html'))).filter(
    (src) => !homeScripts.includes(src),
  );
  for (const src of own) pageLoaded.add(src);
  check(own.length > 0, `${path}: no chunk of its own; the page is not split out`);
  const bytes = own.reduce((sum, src) => sum + gzipSync(readFileSync(join(dist, src))).length, 0);
  pageSizes.push(`${path} ${(bytes / 1024).toFixed(1)} kB`);
  const budget = path === '/rules/' ? rulesPageBudget : lazyJsBudget;
  check(
    bytes <= budget,
    `${path}: page JS is ${(bytes / 1024).toFixed(1)} kB gzip (budget ${budget / 1024} kB)`,
  );
}

// the CSP allows no blob: or data: workers
const onDemand = files
  .filter((file) => file.endsWith('.js'))
  .map((file) => `/${relative(dist, file)}`)
  .filter((src) => src !== '/sw.js')
  .filter((src) => !pageLoaded.has(src));
const homeCode = homeScripts.map((src) => read(join(dist, src))).join('\n');
const worker = onDemand.find((src) => src.startsWith('/assets/scan.worker-'));
check(
  worker !== undefined && homeCode.includes(worker),
  'the scanner page does not refer to a worker script',
);

const pageCode = [...pageLoaded].map((src) => read(join(dist, src))).join('\n');
/** @type {string[]} */
const lazySizes = [];
for (const src of onDemand.filter((src) => src !== worker)) {
  const name = src.replace('/assets/', '');
  // a part of a view can be a chunk of its own, loaded by the chunk of the view
  const others = onDemand.filter((other) => other !== src);
  const isLoaded =
    pageCode.includes(name) || others.some((other) => read(join(dist, other)).includes(name));
  check(isLoaded, `no page loads ${src}`);
  const kB = gzipSync(readFileSync(join(dist, src))).length / 1024;
  lazySizes.push(`${name.split('-')[0]} ${kB.toFixed(1)} kB`);
  check(
    kB * 1024 <= lazyJsBudget,
    `${src} is ${kB.toFixed(1)} kB gzip (budget ${lazyJsBudget / 1024} kB)`,
  );
}
for (const view of ['Result', 'Comparison']) {
  check(
    onDemand.some((src) => src.startsWith(`/assets/${view}-`)),
    `the view ${view} is not a chunk of its own`,
  );
}
const workerBytes = worker ? gzipSync(readFileSync(join(dist, worker))).length : 0;
check(
  workerBytes <= workerJsBudget,
  `the worker is ${(workerBytes / 1024).toFixed(1)} kB gzip (budget ${workerJsBudget / 1024} kB)`,
);

/** @type {Record<string, string[]>} */
const prerenderedContent = {
  '/': [
    '>See what a Minecraft mod can do before you install it</h1>',
    ' for="jar-file">Drop a jar file here or choose one</label><input type="file"',
    'Up to 256 MB',
    '<noscript><p class="error">Error: The scan needs JavaScript',
    'What it does not do</h2>',
    'The file is never uploaded',
    'Not affiliated with Mojang, Microsoft, Modrinth or VirusTotal',
  ],
  '/compare/': [
    '>Compare</h1>',
    'First file: the original or older one</h2>',
    'Both files stay on your computer. Up to',
    '<noscript><p class="error">Error: The comparison needs JavaScript',
    'What it does not show</h2>',
  ],
  '/rules/': [
    '>Rules</h1>',
    'id="CHAIN-002">CHAIN-002',
    'id="LOAD-001"',
    'Common legitimate uses',
    'does not show that a file is fine',
  ],
  '/changes/': [
    '>What’s new</h1>',
    'What is checked right now</h2>',
    'href="/rules/#network"',
    '<time dateTime="2026-12-21"',
  ],
  '/virustotal-key/': [
    '>VirusTotal key</h1>',
    'virustotal.com/gui/my-apikey',
    '4 requests per minute and 500 per day',
  ],
  '/privacy/': [
    '>Privacy</h1>',
    'The file, its file name and the result of the scan are not sent anywhere',
    'Asking Modrinth</h2>',
    'the function stores and logs nothing',
    'the function stores and logs neither of them',
    'Nothing is stored unless you choose',
  ],
  '/how-it-works/': [
    '>How it works</h1>',
    'never uploads',
    'id="ZIP-007"',
    'id="calls">Following the calls</h3>',
    'id="hidden-texts">Working out hidden texts</h3>',
    'id="archive">Looking at the archive</h3>',
    'id="classes">Looking at the code yourself</h3>',
    'How to read a finding</h2>',
    'id="compare">Comparing two files</h2>',
    'id="modrinth">Asking Modrinth</h3>',
    'What it cannot see</h2>',
  ],
};
for (const [path, needles] of Object.entries(prerenderedContent)) {
  const html = read(join(dist, path, 'index.html'));
  for (const needle of needles) {
    check(html.includes(needle), `${path}: prerendered HTML is missing ${needle}`);
  }
}

checkFonts();
checkHeaders();
checkFunctions();
checkSecurityTxt();

report();

function checkFonts() {
  for (const file of files.filter((f) => f.endsWith('.css'))) {
    for (const url of all(read(file), /url\(["']?\/([^)"']+)["']?\)/g)) {
      check(existsSync(join(dist, url)), `${relative(dist, file)}: /${url} is not in dist/`);
    }
  }
  check(existsSync(join(dist, 'fonts/OFL.txt')), 'the font licence fonts/OFL.txt is missing');
}

function checkFunctions() {
  const folder = join(root, 'netlify/functions');
  /** @type {Record<string, string>} */
  const hosts = {
    'modrinth.mts': 'https://api.modrinth.com',
    'virustotal.mts': 'https://www.virustotal.com',
  };
  const names = readdirSync(folder).sort();
  // Netlify deploys every file in this folder
  check(
    names.join() === Object.keys(hosts).join(),
    `netlify/functions has other files: ${names.join()}`,
  );
  const shared = walk(join(root, 'netlify/shared'));
  for (const file of [...names.map((name) => join(folder, name)), ...shared]) {
    const name = relative(root, file);
    const code = read(file);
    const urls = [...new Set(all(code, /fetch\(\s*[`'"](https?:\/\/[^/`'"]+)/g))];
    const host = hosts[relative(folder, file)] ?? '';
    check(urls.join() === host, `${name} asks ${urls.join()}`);
    check(
      all(code, /(\bfetch\()/g).length === (host ? 1 : 0),
      `${name} has a request to an address that is not written there`,
    );
    check(!/console\.|access-control/i.test(code), `${name} writes a log or allows other sites`);
  }
  check(
    read(join(root, 'netlify.toml')).includes('directory = "netlify/functions"'),
    'netlify.toml: no folder for functions',
  );
  // VirusTotal keys are 64 hex digits
  const known = new Set(all(read(join(root, 'src/scan/rules/knownFiles.ts')), /'([0-9a-f]{64})'/g));
  for (const file of files.filter((name) => /\.(?:js|html|css|txt|xml)$/.test(name))) {
    const keys = all(read(file), /\b([0-9a-f]{64})\b/gi).filter((key) => !known.has(key));
    check(keys.length === 0, `${relative(dist, file)}: has a possible key`);
  }
}

function checkHeaders() {
  const netlify = read(join(root, 'netlify.toml'));
  const csp = /Content-Security-Policy = "([^"]+)"/.exec(netlify)?.[1] ?? '';
  const directives = csp.split(';').map((directive) => directive.trim());
  for (const directive of [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ]) {
    check(directives.includes(directive), `netlify.toml: the CSP has no exact "${directive}"`);
  }
  check(!/unsafe-|blob:|https?:|\*/.test(csp), `netlify.toml: the CSP is too loose: ${csp}`);
  check(/to = "\/404\.html"\s+status = 404/.test(netlify), 'netlify.toml: no real-404 rule');
}

// RFC 9116
function checkSecurityTxt() {
  const text = read(join(dist, '.well-known/security.txt'));
  check(/^Contact: \S+$/m.test(text), 'security.txt: no Contact field');
  check(
    text.includes(`\nCanonical: ${siteUrl}/.well-known/security.txt`),
    'security.txt: Canonical does not match site.url',
  );
  const daysLeft =
    (Date.parse(/^Expires: (\S+)$/m.exec(text)?.[1] ?? '') - Date.now()) / 86_400_000;
  check(daysLeft > 0 && daysLeft < 366, `security.txt: Expires is missing, past or too far ahead`);
  if (text.includes('placeholder')) {
    console.warn('check-dist: WARNING: security.txt still has the placeholder contact address');
  }
}

function report() {
  if (failures.length > 0) {
    console.error(`check-dist: ${failures.length} problem(s)\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log(
    `check-dist: ok (${htmlFiles.length} pages, initial JS ${(initialBytes / 1024).toFixed(1)} kB gzip; pages: ${pageSizes.join(', ')}; on demand: ${lazySizes.join(', ')}; worker ${(workerBytes / 1024).toFixed(1)} kB)`,
  );
}
