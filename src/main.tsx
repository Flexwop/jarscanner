import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './App';
import { canonicalRedirect, matchRoute } from './routes';
import { RouterProvider } from './router/RouterProvider';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/forms.css';
import './styles/severity.css';

const redirect = canonicalRedirect(window.location.pathname);
if (redirect) {
  history.replaceState(history.state, '', redirect + window.location.search + window.location.hash);
}

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing from index.html');

const app = (
  <StrictMode>
    <RouterProvider>
      <App />
    </RouterProvider>
  </StrictMode>
);

// 404.html is generic, and some servers answer a non-canonical path with another page's HTML. The
// dev server has nothing prerendered.
const renderFresh =
  redirect !== null ||
  matchRoute(window.location.pathname).kind === 'notFound' ||
  root.firstElementChild === null;

if (renderFresh) {
  createRoot(root).render(app);
} else {
  hydrateRoot(root, app);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // without it the site works too, only not offline
  navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}
