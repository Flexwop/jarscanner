import { severities } from '../../../scan/findings';
import { count, formatNumber } from '../numbers';
import { SeverityLabel } from '../SeverityLabel';
import { severityNames } from '../severityNames';
import { countWorst } from './describeMany';
import type { ListedFile } from './manyScan';
import { worstOrder } from './overview';
import { worstNames } from './worstNames';
import styles from '../Result.module.css';

export function WorstCounts({ files }: { files: readonly ListedFile[] }) {
  const counts = countWorst(files);
  const worst = severities.find((severity) => counts[severity] > 0);
  return (
    <div className={styles.counts}>
      {worst ? (
        <p className={styles.worst} data-severity={worst}>
          <strong>{formatNumber(counts[worst])}</strong> {counts[worst] === 1 ? 'file' : 'files'}{' '}
          with {severityNames[worst]}
        </p>
      ) : (
        <p className={counts.unread > 0 ? `${styles.noWorst} ${styles.unchecked}` : styles.noWorst}>
          {counts.unread > 0
            ? `${count(counts.unread, 'file')} not checked`
            : counts.none > 0
              ? 'No rule matched'
              : 'Reading'}
        </p>
      )}
      <table>
        <caption className="visually-hidden">Files by their highest finding</caption>
        <tbody>
          {worstOrder.map((name) => {
            const isSeverity = name !== 'none' && name !== 'unread';
            return (
              <tr key={name} className={counts[name] ? undefined : styles.none}>
                <th scope="row">
                  {counts[name] && isSeverity ? (
                    <SeverityLabel severity={name} />
                  ) : (
                    worstNames[name]
                  )}
                </th>
                <td>{formatNumber(counts[name])}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
