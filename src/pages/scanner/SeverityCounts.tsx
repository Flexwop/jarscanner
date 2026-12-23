import { severities } from '../../scan/findings';
import type { Entry } from './entries';
import { formatNumber } from './numbers';
import { SeverityLabel } from './SeverityLabel';
import { severityNames } from './severityNames';
import styles from './Result.module.css';

interface SeverityCountsProps {
  // null = not checked, must not look like 0 findings
  entries: readonly Entry[] | null;
  areNew?: boolean;
}

export function SeverityCounts({ entries, areNew = false }: SeverityCountsProps) {
  const found = severities.map((severity) => ({
    severity,
    count: entries?.filter(({ main }) => main.severity === severity).length ?? null,
  }));
  const worst = found.find(({ count }) => count);
  return (
    <div className={styles.counts}>
      {worst ? (
        <p className={styles.worst} data-severity={worst.severity}>
          <strong>{formatNumber(worst.count ?? 0)}</strong> {areNew && 'new '}
          {severityNames[worst.severity]} {worst.count === 1 ? 'finding' : 'findings'}
        </p>
      ) : (
        // no large zero, it would look like a passing grade
        <p className={entries ? styles.noWorst : `${styles.noWorst} ${styles.unchecked}`}>
          {!entries ? 'Not checked' : areNew ? 'No new finding' : 'No rule matched'}
        </p>
      )}
      <table>
        <caption className="visually-hidden">
          {areNew ? 'New findings' : 'Findings'} by severity
        </caption>
        <tbody>
          {found.map(({ severity, count }) => (
            <tr key={severity} className={count ? undefined : styles.none}>
              <th scope="row">
                {count ? <SeverityLabel severity={severity} /> : severityNames[severity]}
              </th>
              <td>{count === null ? 'Not run' : formatNumber(count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
