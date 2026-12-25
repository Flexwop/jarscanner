import { findReportById } from '../../../scan/rules/fileReports';
import { knownFiles } from '../../../scan/rules/knownFiles';
import { SourceLinks } from '../../scanner/SourceLinks';
import styles from '../Rules.module.css';

export default function KnownFiles() {
  return Object.entries(knownFiles).map(([id, hashes]) => {
    const report = findReportById(id);
    if (!report) return null;
    const { name, by, date, sources } = report;
    return (
      <section key={id} className={styles.rule}>
        <h3>
          Files of {name}, published by {by}, {date}
        </h3>
        <ul className={styles.hashes}>
          {hashes.map((hash) => (
            <li key={hash}>
              <code>{hash}</code>
            </li>
          ))}
        </ul>
        <SourceLinks sources={sources} />
      </section>
    );
  });
}
