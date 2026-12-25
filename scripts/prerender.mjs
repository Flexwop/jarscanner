// Runs after the client and SSR builds. Writes the HTML files, sitemap.xml and robots.txt.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = `${root}dist`;
const distServer = `${root}dist-server`;

/**
 * same as PrerenderRoute in src/entry-server.tsx
 * @typedef {{ path: string; title: string; description: string; pageSlug?: string; indexable: boolean }} Route
 */

/** @type {Route[]} */
const routes = [];
/** @type {{ name: string; url: string; repo: string }} */
let site;
/** @type {(url: string) => Promise<string>} */
let render;
{
  const entry = await import(pathToFileURL(`${distServer}/entry-server.js`).href);
  routes.push(...entry.routes);
  site = entry.site;
  render = entry.render;
}

/** @typedef {{ file: string; imports?: string[]; css?: string[]; isEntry?: boolean; isDynamicEntry?: boolean }} Chunk */
/** @type {Record<string, Chunk>} */
const manifest = JSON.parse(await readFile(`${dist}/.vite/manifest.json`, 'utf8'));
const template = await readFile(`${dist}/index.html`, 'utf8');

/** @type {string[]} */
const errors = [];

const securityTxt = await readFile(`${dist}/.well-known/security.txt`, 'utf8');
if (securityTxt.includes('placeholder')) {
  console.warn(
    [
      '',
      'WARNING: public/.well-known/security.txt still has the placeholder contact address.',
      '         Set a real alias address before deploying.',
      '',
    ].join('\n'),
  );
}

/** @param {string} text */
function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * @param {string} key
 * @param {Set<string>} seen
 * @returns {Chunk[]}
 */
function staticChunks(key, seen = new Set()) {
  const chunk = manifest[key];
  if (!chunk || seen.has(key)) return [];
  seen.add(key);
  return [chunk, ...(chunk.imports ?? []).flatMap((child) => staticChunks(child, seen))];
}

const entryKey = Object.keys(manifest).find((key) => manifest[key]?.isEntry);
if (!entryKey) throw new Error('No entry chunk in the Vite manifest');
const initialFiles = new Set(
  staticChunks(entryKey).flatMap((chunk) => [chunk.file, ...(chunk.css ?? [])]),
);

/**
 * what the page needs on top of the entry
 * @param {string} slug
 * @returns {{ scripts: string[]; styles: string[] }}
 */
function pageFiles(slug) {
  // not in subfolders, the page loads those itself later
  const key = Object.keys(manifest).find(
    (k) => manifest[k]?.isDynamicEntry && dirname(k) === `src/pages/${slug}`,
  );
  if (!key) {
    errors.push(
      `No chunk found for page "${slug}" (expected a lazy import from src/pages/${slug}/)`,
    );
    return { scripts: [], styles: [] };
  }
  const chunks = staticChunks(key);
  const notInitial = (/** @type {string} */ file) => !initialFiles.has(file);
  return {
    scripts: chunks.map((chunk) => chunk.file).filter(notInitial),
    styles: [...new Set(chunks.flatMap((chunk) => chunk.css ?? []))].filter(notInitial),
  };
}

/** @param {Route} route */
function headFor(route) {
  const url = site.url + route.path;
  const tags = [
    `<title>${escapeHtml(route.title)}</title>`,
    `<meta name="description" content="${escapeHtml(route.description)}" />`,
  ];
  if (route.indexable) {
    tags.push(`<link rel="canonical" href="${url}" />`);
  } else {
    tags.push('<meta name="robots" content="noindex" />');
  }
  tags.push(
    `<meta property="og:title" content="${escapeHtml(route.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(route.description)}" />`,
  );
  if (route.indexable) tags.push(`<meta property="og:url" content="${url}" />`);
  tags.push(
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${escapeHtml(site.name)}" />`,
    '<meta name="twitter:card" content="summary" />',
  );
  for (const file of route.pageSlug ? pageFiles(route.pageSlug).scripts : []) {
    tags.push(`<link rel="modulepreload" crossorigin href="/${file}" />`);
  }
  return tags.join('\n    ');
}

/**
 * Vite only adds a page's CSS once its chunk runs, so the prerendered page would flash unstyled.
 * Has to come after the site CSS to keep the cascade order.
 * @param {Route} route
 */
function pageStyles(route) {
  const styles = route.pageSlug ? pageFiles(route.pageSlug).styles : [];
  return styles.map((file) => `  <link rel="stylesheet" crossorigin href="/${file}">\n  `).join('');
}

/** @param {string} path */
function outputFile(path) {
  if (path.endsWith('.html')) return `${dist}${path}`;
  return `${dist}${path}index.html`;
}

const seenTitles = new Set();
const seenDescriptions = new Set();

for (const route of routes) {
  if (seenTitles.has(route.title)) errors.push(`Duplicate title: "${route.title}"`);
  if (seenDescriptions.has(route.description)) {
    errors.push(`Duplicate description on ${route.path}`);
  }
  if (route.description.length > 160) {
    errors.push(`Description on ${route.path} is ${route.description.length} chars (max 160)`);
  }
  seenTitles.add(route.title);
  seenDescriptions.add(route.description);

  const appHtml = await render(route.path);
  if (!appHtml.trim()) errors.push(`${route.path} rendered empty`);

  // functions, so `$` in the content isn't treated as a pattern
  const html = template
    .replace('<!--head-->', () => headFor(route))
    .replace('<!--app-->', () => appHtml)
    .replace('</head>', () => `${pageStyles(route)}</head>`);
  const file = outputFile(route.path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
}

const indexable = routes.filter((route) => route.indexable);
const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...indexable.map((route) => `  <url><loc>${site.url}${route.path}</loc></url>`),
  '</urlset>',
  '',
].join('\n');
await writeFile(`${dist}/sitemap.xml`, sitemap);
await writeFile(
  `${dist}/robots.txt`,
  `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`,
);

await rm(distServer, { recursive: true, force: true });
await rm(`${dist}/.vite`, { recursive: true, force: true });

await writeServiceWorker();

if (errors.length > 0) {
  console.error(`prerender failed:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`prerendered ${routes.length} pages, sitemap.xml, robots.txt`);

// Lists every file of the site, so that it also works offline.
async function writeServiceWorker() {
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => `/${relative(dist, join(entry.parentPath, entry.name)).replaceAll('\\', '/')}`)
    .filter((path) => !/^\/(?:404\.html|sitemap\.xml|robots\.txt|\.well-known\/)/.test(path))
    .sort();
  const hash = createHash('sha256');
  for (const path of paths) hash.update(path).update(await readFile(`${dist}${path}`));
  const files = paths.map((path) => path.replace(/index\.html$/, ''));
  const source = await readFile(`${root}scripts/service-worker.template`, 'utf8');
  await writeFile(
    `${dist}/sw.js`,
    source
      .replace('__CACHE__', `site-${hash.digest('hex').slice(0, 16)}`)
      .replace('__FILES__', () => JSON.stringify(files)),
  );
}
