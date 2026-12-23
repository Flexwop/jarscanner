import { describe, expect, it } from 'vitest';
import { canonicalRedirect, matchRoute } from './routes';

describe('matchRoute', () => {
  it('maps / to the scanner', () => {
    expect(matchRoute('/')).toEqual({ kind: 'scanner' });
  });

  it('maps a page path with and without trailing slash', () => {
    for (const path of ['/how-it-works', '/how-it-works/']) {
      const match = matchRoute(path);
      expect(match.kind === 'doc' && match.page.slug).toBe('how-it-works');
    }
  });

  it('maps unknown and nested paths to notFound', () => {
    expect(matchRoute('/nope')).toEqual({ kind: 'notFound' });
    expect(matchRoute('/how-it-works/extra')).toEqual({ kind: 'notFound' });
    expect(matchRoute('//')).toEqual({ kind: 'notFound' });
  });
});

describe('canonicalRedirect', () => {
  it('adds the trailing slash to page paths only', () => {
    expect(canonicalRedirect('/how-it-works')).toBe('/how-it-works/');
    expect(canonicalRedirect('/how-it-works/')).toBeNull();
    expect(canonicalRedirect('/')).toBeNull();
    expect(canonicalRedirect('/nope')).toBeNull();
  });
});
