import { severities, type Finding } from '../../scan/findings';
import type { Contents } from './contents/contentsClient';
import type { Entry } from './entries';
import { FindingEntry } from './FindingEntry';
import { ProofList } from './ProofList';
import { proofsOf } from './proofs';
import styles from './Result.module.css';

interface FindingRowsProps {
  entries: readonly Entry[];
  contents: Contents;
  noteFor?: (finding: Finding) => string | null;
}

export function FindingRows({ entries, ...rest }: FindingRowsProps) {
  const sorted = severities.flatMap((severity) =>
    entries.filter(({ main }) => main.severity === severity),
  );
  return (
    <div className={styles.findings}>
      {/* screen readers get full sentences in the rows */}
      <div className={styles.columnNames} aria-hidden="true">
        <span>Severity</span>
        <span>Finding</span>
        <span>Rule</span>
        <span>Places</span>
      </div>
      {sorted.map((entry) => (
        <div key={entry.main.id} className={styles.row}>
          <FindingEntry entry={entry} {...rest} />
          <ProofList proofs={proofsOf(entry)} of={entry.main.id} />
        </div>
      ))}
    </div>
  );
}
