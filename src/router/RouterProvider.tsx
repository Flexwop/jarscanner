import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export interface RouterLocation {
  pathname: string;
  search: string;
  hash: string;
}

interface Router {
  location: RouterLocation;
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

type PendingNavigation = { kind: 'push' } | { kind: 'pop'; scrollY: number };

const RouterContext = createContext<Router | null>(null);

export function useRouter(): Router {
  const router = useContext(RouterContext);
  if (!router) throw new Error('useRouter must be used inside <RouterProvider>');
  return router;
}

function readLocation(url: URL | Location): RouterLocation {
  return { pathname: url.pathname, search: url.search, hash: url.hash };
}

function savedScrollY(state: unknown): number {
  if (typeof state === 'object' && state !== null && 'scrollY' in state) {
    const { scrollY } = state;
    if (typeof scrollY === 'number') return scrollY;
  }
  return 0;
}

function focusHeading() {
  document.querySelector<HTMLElement>('#main h1')?.focus({ preventScroll: true });
}

interface RouterProviderProps {
  // server rendering only
  url?: string;
  children: ReactNode;
}

export function RouterProvider({ url, children }: RouterProviderProps) {
  const [location, setLocation] = useState(() =>
    readLocation(url === undefined ? window.location : new URL(url, 'http://localhost')),
  );
  const pending = useRef<PendingNavigation | null>(null);
  const currentPathname = useRef(location.pathname);

  useEffect(() => {
    history.scrollRestoration = 'manual';

    function onPopState(event: PopStateEvent) {
      const next = readLocation(window.location);
      // hash jumps are left to the browser
      if (next.pathname !== currentPathname.current) {
        pending.current = { kind: 'pop', scrollY: savedScrollY(event.state) };
      }
      startTransition(() => setLocation(next));
    }

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    currentPathname.current = location.pathname;
    const navigation = pending.current;
    pending.current = null;
    if (!navigation) return;

    focusHeading();
    if (navigation.kind === 'pop') {
      // wait until the restored page has its full height
      const frame = requestAnimationFrame(() => window.scrollTo(0, navigation.scrollY));
      return () => cancelAnimationFrame(frame);
    }
    const target = location.hash
      ? document.getElementById(decodeURIComponent(location.hash.slice(1)))
      : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [location]);

  const navigate = useCallback((to: string, options: { replace?: boolean } = {}) => {
    const target = new URL(to, window.location.href);
    const path = target.pathname + target.search + target.hash;
    const { pathname, search, hash } = window.location;
    // same URL: no duplicate history entry
    if (options.replace || path === pathname + search + hash) {
      history.replaceState(history.state, '', path);
    } else {
      history.replaceState({ ...history.state, scrollY: window.scrollY }, '');
      history.pushState(null, '', path);
    }
    pending.current = { kind: 'push' };
    startTransition(() => setLocation(readLocation(target)));
  }, []);

  const router = useMemo(() => ({ location, navigate }), [location, navigate]);
  return <RouterContext value={router}>{children}</RouterContext>;
}
