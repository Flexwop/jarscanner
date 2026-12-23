import { site } from '../config';
import { pages } from '../pages/registry';
import { Link } from '../router/Link';
import { useRouter } from '../router/RouterProvider';
import { pagePath } from '../routes';

const links = [
  { path: '/', title: 'Scanner' },
  ...pages
    .filter(({ inFooter }) => !inFooter)
    .map((page) => ({ path: pagePath(page), title: page.title })),
];

export function Header() {
  const { location } = useRouter();
  return (
    <header className="site-header">
      <div className="container site-header-row">
        <Link href="/" className="site-name">
          {site.name}
        </Link>
        <nav aria-label="Pages">
          <ul className="site-nav">
            {links.map(({ path, title }) => (
              <li key={path}>
                <Link href={path} aria-current={location.pathname === path ? 'page' : undefined}>
                  {title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
