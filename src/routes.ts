import { site } from './config';
import { pages, type DocPage } from './pages/registry';

export type Match = { kind: 'scanner' } | { kind: 'doc'; page: DocPage } | { kind: 'notFound' };

/** Netlify serves this for unknown URLs */
export const notFoundPath = '/404.html';

export function pagePath(page: DocPage): string {
  return `/${page.slug}/`;
}

export function matchRoute(pathname: string): Match {
  if (pathname === '/') return { kind: 'scanner' };
  const slug = /^\/([^/]+)\/?$/.exec(pathname)?.[1];
  const page = pages.find((p) => p.slug === slug);
  return page ? { kind: 'doc', page } : { kind: 'notFound' };
}

export function canonicalRedirect(pathname: string): string | null {
  const match = matchRoute(pathname);
  if (match.kind !== 'doc') return null;
  const canonical = pagePath(match.page);
  return pathname === canonical ? null : canonical;
}

export function documentTitle(match: Match): string {
  switch (match.kind) {
    case 'scanner':
      return `${site.name} – ${site.tagline}`;
    case 'doc':
      return `${match.page.title} – ${site.name}`;
    case 'notFound':
      return `Page not found – ${site.name}`;
  }
}

export function documentDescription(match: Match): string {
  switch (match.kind) {
    case 'scanner':
      return site.description;
    case 'doc':
      return match.page.description;
    case 'notFound':
      return `There is no page at this address. ${site.name} opens Minecraft mod and plugin jars in the browser.`;
  }
}
