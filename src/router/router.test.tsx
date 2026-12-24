import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { RouterProvider } from './RouterProvider';

function renderApp() {
  return render(
    <RouterProvider>
      <App />
    </RouterProvider>,
  );
}

function navLink(name: string) {
  return within(screen.getByRole('navigation', { name: 'Pages' })).getByRole('link', { name });
}

function setScrollY(value: number) {
  Object.defineProperty(window, 'scrollY', { value, configurable: true });
}

beforeEach(() => {
  history.replaceState(null, '', '/');
  setScrollY(0);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('router', () => {
  it('pushes a history entry and renders the new page on link click', async () => {
    const user = userEvent.setup();
    renderApp();
    const lengthBefore = history.length;

    await user.click(navLink('How it works'));

    expect(await screen.findByRole('heading', { level: 1, name: 'How it works' })).toBeTruthy();
    expect(window.location.pathname).toBe('/how-it-works/');
    expect(history.length).toBe(lengthBefore + 1);
  });

  it('does not add a history entry for a link to the current page', async () => {
    const user = userEvent.setup();
    renderApp();
    const lengthBefore = history.length;

    await user.click(screen.getByRole('link', { name: "flexwop's jar scanner" }));

    expect(history.length).toBe(lengthBefore);
    expect(window.location.pathname).toBe('/');
  });

  it('marks the current nav link', async () => {
    const user = userEvent.setup();
    renderApp();
    expect(navLink('How it works').getAttribute('aria-current')).toBeNull();
    await user.click(navLink('How it works'));
    await waitFor(() => expect(navLink('How it works').getAttribute('aria-current')).toBe('page'));
  });

  it('focuses the h1 after navigation but not on initial render', async () => {
    const user = userEvent.setup();
    renderApp();
    expect(document.activeElement).not.toBe(screen.getByRole('heading', { level: 1 }));

    await user.click(navLink('How it works'));

    const heading = await screen.findByRole('heading', { level: 1, name: 'How it works' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it('restores the previous page and its scroll position on history.back()', async () => {
    const user = userEvent.setup();
    renderApp();
    setScrollY(300);

    await user.click(navLink('How it works'));
    await screen.findByRole('heading', { level: 1, name: 'How it works' });
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0);
    setScrollY(0);

    act(() => history.back());

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'See what a Minecraft mod can do before you install it',
    });
    expect(window.location.pathname).toBe('/');
    await waitFor(() => expect(window.scrollTo).toHaveBeenLastCalledWith(0, 300));
    expect(document.activeElement).toBe(heading);
  });

  it('renders NotFound for an unknown path', () => {
    history.replaceState(null, '', '/nope');
    renderApp();
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
    expect(screen.getByText('/nope')).toBeTruthy();
  });
});
