import { pages } from '../pages/registry';
import { Link } from '../router/Link';
import { useRouter } from '../router/RouterProvider';
import { pagePath } from '../routes';

export function Footer() {
  const { location } = useRouter();
  const links = pages.filter(({ inFooter }) => inFooter);
  return (
    <footer className="site-footer">
      <div className="container">
        <p>Runs in your browser. The file is never uploaded; no cookies, no analytics.</p>
        <p>Not affiliated with Mojang, Microsoft, Modrinth or VirusTotal.</p>
        <nav aria-label="More pages">
          <ul className="site-nav">
            {links.map((page) => (
              <li key={page.slug}>
                <Link
                  href={pagePath(page)}
                  aria-current={location.pathname === pagePath(page) ? 'page' : undefined}
                >
                  {page.title}
                </Link>
              </li>
            ))}
            <li>
              <a href="https://flexwop.studio/legal-notice/">Legal notice</a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
