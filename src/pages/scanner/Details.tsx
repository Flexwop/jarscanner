import type { ScanResult } from '../../scan/messages';
import { Facts } from './Facts';
import { HashList } from './HashList';
import { Metadata } from './Metadata';
import { Problems } from './Problems';
import { ReportButtons } from './report/ReportButtons';
import styles from './Result.module.css';

export function Details({ file, result }: { file: File; result: ScanResult }) {
  const { problems, descriptors, hashes } = result;
  return (
    <>
      <h3>Problems reading the file</h3>
      <Problems problems={problems} />
      <div className={styles.columns}>
        <div>
          <h3>File</h3>
          <Facts file={file} result={result} />
        </div>
        {descriptors.length > 0 && (
          <div>
            <h3>Declared metadata</h3>
            <Metadata descriptors={descriptors} />
          </div>
        )}
      </div>
      <h3>Hashes</h3>
      <HashList hashes={hashes} />
      <h3>Report</h3>
      <ReportButtons file={file} result={result} />
    </>
  );
}
