import { Layout } from './layout/Layout';
import { PageHead } from './layout/PageHead';
import { DocPage } from './pages/DocPage';
import { NotFound } from './pages/NotFound';
import { Scanner } from './pages/scanner/Scanner';
import { documentTitle, matchRoute, type Match } from './routes';
import { useRouter } from './router/RouterProvider';

function Page({ match, pathname }: { match: Match; pathname: string }) {
  switch (match.kind) {
    case 'scanner':
      return <Scanner />;
    case 'doc':
      return <DocPage page={match.page} />;
    case 'notFound':
      return <NotFound pathname={pathname} />;
  }
}

export function App() {
  const { location } = useRouter();
  const match = matchRoute(location.pathname);
  return (
    <Layout>
      <PageHead title={documentTitle(match)} />
      <Page match={match} pathname={location.pathname} />
    </Layout>
  );
}
