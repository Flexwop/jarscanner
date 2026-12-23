import { Fragment } from 'react';
import type { Source } from '../../scan/rules/indicator';

interface SourceLinksProps {
  sources: readonly Source[];
  withLabel?: boolean;
}

/** new tab, or the result would be lost */
export function SourceLinks({ sources, withLabel = true }: SourceLinksProps) {
  return (
    <p className="hint">
      {withLabel && `${sources.length === 1 ? 'Source' : 'Sources'} (new tab): `}
      {sources.map(({ title, url }, index) => (
        <Fragment key={url}>
          {index > 0 && '; '}
          <a href={url} target="_blank" rel="noopener noreferrer">
            {title}
          </a>
        </Fragment>
      ))}
    </p>
  );
}
