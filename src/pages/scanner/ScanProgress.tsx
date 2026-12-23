import type { Progress } from '../../scan/messages';
import { displayText } from './displayText';
import { formatNumber } from './numbers';
import styles from './Scanner.module.css';

interface ScanProgressProps {
  file: File;
  progress: Progress | null;
  onCancel: () => void;
}

export function ScanProgress({ file, progress, onCancel }: ScanProgressProps) {
  return (
    <div className={styles.progress}>
      <label htmlFor="scan-progress">Reading {displayText(file.name)}</label>
      <progress id="scan-progress" value={progress?.done ?? 0} max={progress?.total || 1} />
      <p className="hint">
        {progress
          ? `${formatNumber(progress.done)} of ${formatNumber(progress.total)} entries read.`
          : 'Opening the file.'}
      </p>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
