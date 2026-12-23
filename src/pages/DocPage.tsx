import { Suspense } from 'react';
import type { DocPage as Page } from './registry';

export function DocPage({ page }: { page: Page }) {
  return (
    <>
      <h1 tabIndex={-1}>{page.title}</h1>
      <p className="summary">{page.summary}</p>
      <Suspense>
        <page.Component />
      </Suspense>
    </>
  );
}
