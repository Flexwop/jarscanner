import { saveFile } from '../../../browser/saveFile';
import { CopyButton } from '../../../components/CopyButton';
import type { ScanResult } from '../../../scan/messages';
import { jsonReport, markdownReport, reportName, type FileFacts } from './report';
import styles from '../Result.module.css';

export function ReportButtons({ file, result }: { file: FileFacts; result: ScanResult }) {
  return (
    <>
      <p>
        The result as a file, for example to show it to the author of the mod. It has texts from the
        jar, such as addresses, and nothing about you except the name of the file.
      </p>
      <div className={styles.buttons}>
        <CopyButton text={markdownReport(file, result)} what="report as Markdown" isNamed />
        <button
          type="button"
          onClick={() => saveFile(markdownReport(file, result), reportName(file.name, 'md'))}
        >
          Save Markdown
        </button>
        <button
          type="button"
          onClick={() => saveFile(jsonReport(file, result), reportName(file.name, 'json'))}
        >
          Save JSON
        </button>
      </div>
    </>
  );
}
