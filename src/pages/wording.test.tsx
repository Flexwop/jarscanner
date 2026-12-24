import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { App } from '../App';
import { site } from '../config';
import { RouterProvider } from '../router/RouterProvider';
import { documentDescription, documentTitle, matchRoute } from '../routes';

afterEach(cleanup);

// nothing that reads like a verdict or a virus scanner
const forbidden =
  /\b(safe|safely|clean|secure|trusted|verified|malware|virus|antivirus|threats?|infected|harmless)\b|virus-free|(malware|virus) (detected|found)|!/i;

it.each([
  ['/', 'See what a Minecraft mod can do before you install it'],
  ['/compare/', 'Compare'],
  ['/how-it-works/', 'How it works'],
  ['/rules/', 'Rules'],
  ['/changes/', 'What’s new'],
  ['/virustotal-key/', 'VirusTotal key'],
  ['/privacy/', 'Privacy'],
  ['/404.html', 'Page not found'],
])('%s makes no promise about files', async (path, heading) => {
  history.replaceState(null, '', path);
  render(
    <RouterProvider>
      <App />
    </RouterProvider>,
  );
  await screen.findByRole('heading', { level: 1, name: heading });
  if (path === '/compare/') await screen.findByRole('heading', { name: 'What it shows' });
  if (path === '/how-it-works/') await screen.findByRole('heading', { name: 'Limits' });
  if (path === '/rules/') await screen.findByRole('heading', { name: /^META-002/ });
  if (path === '/changes/')
    await screen.findByRole('heading', { name: 'What is checked right now' });
  if (path === '/virustotal-key/') await screen.findByRole('heading', { name: 'Getting the key' });
  if (path === '/privacy/') await screen.findByRole('heading', { name: 'Your file' });
  expect(document.body.textContent).not.toMatch(forbidden);
  const match = matchRoute(path);
  expect(documentTitle(match) + documentDescription(match) + site.tagline).not.toMatch(forbidden);
});
