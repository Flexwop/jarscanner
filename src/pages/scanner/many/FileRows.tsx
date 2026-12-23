import { memo } from 'react';
import { severities } from '../../../scan/findings';
import { displayText } from '../displayText';
import { formatNumber } from '../numbers';
import { SeverityLabel } from '../SeverityLabel';
import { severityNames } from '../severityNames';
import type { FileState, ListedFile } from './manyScan';
import type { Worst } from './overview';
import { worstNames } from './worstNames';
import styles from './ManyFiles.module.css';

interface FileRowsProps {
  files: readonly ListedFile[];
  onOpen: (id: number) => void;
}

export function FileRows({ files, onOpen }: FileRowsProps) {
  return (
    <>
      {/* screen readers get this in words */}
      <div className={styles.columnNames} aria-hidden="true">
        <span>Highest</span>
        <span>File</span>
        <span>Type</span>
        {severities.map((severity) => (
          <span key={severity}>{severityNames[severity]}</span>
        ))}
      </div>
      <ol className={styles.files}>
        {files.map((listed) => (
          <FileRow key={listed.id} listed={listed} onOpen={onOpen} />
        ))}
      </ol>
    </>
  );
}

// memo: there can be 1000 of these
const FileRow = memo(function FileRow({
  listed: { id, file, folder, state },
  onOpen,
}: {
  listed: ListedFile;
  onOpen: (id: number) => void;
}) {
  const overview = state.status === 'done' ? state.overview : null;
  const name = displayText(file.name);
  return (
    <li className={styles.file} data-severity={overview?.worst}>
      <FileStatus state={state} />
      <div className={styles.name}>
        {overview ? (
          <button type="button" data-file={id} onClick={() => onOpen(id)}>
            {name}
          </button>
        ) : (
          <span>{name}</span>
        )}
        {(overview?.name || folder) && (
          <p>
            {overview?.name && `Says it is ${overview.name}`}
            {overview?.name && folder && ', '}
            {folder && `in ${displayText(folder)}`}
          </p>
        )}
        {overview?.isIncomplete && <p className="error">Part of it was not read.</p>}
        {state.status === 'failed' && <p className="error">Error: {state.message}</p>}
      </div>
      {overview && (
        <>
          <p className={styles.type}>{overview.types || 'Unknown type'}</p>
          <p className={styles.counts}>
            {severities.map((severity) => (
              <span key={severity} className={overview.counts[severity] ? undefined : styles.zero}>
                {formatNumber(overview.counts[severity])} <span>{severityNames[severity]} </span>
              </span>
            ))}
          </p>
          {overview.sha256 && (
            <p className={styles.hash}>
              <span className="visually-hidden">SHA-256 </span>
              <code>{overview.sha256}</code>
            </p>
          )}
        </>
      )}
    </li>
  );
});

function FileStatus({ state }: { state: FileState }) {
  if (state.status === 'waiting') return <span className={styles.status}>Waiting</span>;
  if (state.status === 'reading') {
    return <span className={styles.status}>{Math.floor(state.part * 100)} %</span>;
  }
  const worst: Worst = state.status === 'done' ? state.overview.worst : 'unread';
  if (worst !== 'none' && worst !== 'unread') return <SeverityLabel severity={worst} />;
  return (
    <span className={worst === 'unread' ? `${styles.status} ${styles.unread}` : styles.status}>
      {worstNames[worst]}
    </span>
  );
}
