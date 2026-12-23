import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { App } from '../../App';
import { RouterProvider } from '../../router/RouterProvider';
import { indicatorGroups } from '../../scan/rules/catalogue';
import { changelog } from './changelog';

afterEach(cleanup);

it('counts the rules of the catalogue and lists the new ones on their day', async () => {
  history.replaceState(null, '', '/changes/');
  render(
    <RouterProvider>
      <App />
    </RouterProvider>,
  );
  await screen.findByRole('heading', { name: 'What is checked right now' });
  for (const { slug, title, indicators } of indicatorGroups) {
    const link = screen.getByRole('link', { name: title });
    expect(link.getAttribute('href')).toBe(`/rules/#${slug}`);
    expect(link.closest('li')?.textContent).toContain(`${indicators.length} rules`);
  }
  const added = indicatorGroups
    .flatMap(({ indicators }) => indicators)
    .filter((rule) => rule.added);
  for (const { id, title } of added) {
    expect(within(screen.getByRole('main')).getByText(id).closest('li')?.textContent).toContain(
      title,
    );
  }
});

it('has each day once, newest first, and no rule from a day that is missing', () => {
  const days = changelog.map(({ date }) => date);
  expect(days).toEqual([...new Set(days)].sort().reverse());
  for (const day of days) expect(new Date(day).toISOString().slice(0, 10)).toBe(day);
  for (const { added, id } of indicatorGroups.flatMap(({ indicators }) => indicators)) {
    if (added !== undefined) expect(days, id).toContain(added);
  }
});
