import { StrictMode } from 'react';
import { prerender } from 'react-dom/static';
import { App } from './App';
import { pages } from './pages/registry';
import { documentDescription, documentTitle, matchRoute, notFoundPath, pagePath } from './routes';
import { RouterProvider } from './router/RouterProvider';

export { site } from './config';

export interface PrerenderRoute {
  path: string;
  title: string;
  description: string;
  pageSlug?: string;
  indexable: boolean;
}

function route(path: string, indexable = true): PrerenderRoute {
  const match = matchRoute(path);
  return {
    path,
    title: documentTitle(match),
    description: documentDescription(match),
    pageSlug: match.kind === 'doc' ? match.page.slug : undefined,
    indexable,
  };
}

export const routes: PrerenderRoute[] = [
  route('/'),
  ...pages.map((page) => route(pagePath(page))),
  route(notFoundPath, false),
];

export async function render(url: string): Promise<string> {
  // React hides a large Suspense boundary and reveals it with an inline script, which our CSP
  // blocks. Without a size limit it is rendered in place.
  const { prelude } = await prerender(
    <StrictMode>
      <RouterProvider url={url}>
        <App />
      </RouterProvider>
    </StrictMode>,
    { progressiveChunkSize: Infinity },
  );
  return new Response(prelude).text();
}
