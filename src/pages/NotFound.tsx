import { Link } from '../router/Link';
import { notFoundPath } from '../routes';

export function NotFound({ pathname }: { pathname: string }) {
  return (
    <>
      <h1 tabIndex={-1}>Page not found</h1>
      {/* 404.html can't know the path, the client fills it in */}
      {pathname === notFoundPath ? (
        <p>No page at this address.</p>
      ) : (
        <p>
          No page at <code>{pathname}</code>.
        </p>
      )}
      <p>
        <Link href="/">Go to the jar scanner</Link>
      </p>
    </>
  );
}
