import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { saveFile } from '../../../browser/saveFile';
import { displayText } from '../displayText';
import { limitsNote } from '../headline';
import { count } from '../numbers';
import type { Picked } from './collect';
import { overviewCsv } from './csv';
import { describeLeftOut, describeMany, worstOf } from './describeMany';
import { FileRows } from './FileRows';
import type { ManyScan } from './manyScan';
import { OpenedFile } from './OpenedFile';
import { WorstCounts } from './WorstCounts';
import result from '../Result.module.css';
import styles from './ManyFiles.module.css';

interface ManyFilesProps {
  picked: Picked;
  scan: ManyScan;
  onClose: () => void;
}

export function ManyFiles({ picked, scan, onClose }: ManyFilesProps) {
  const snapshot = useSyncExternalStore(scan.subscribe, scan.snapshot);
  const [opened, setOpened] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (opened !== null) return;
    const target = last === null ? 'h2' : `[data-file="${last}"]`;
    top.current?.querySelector<HTMLElement>(target)?.focus();
  }, [opened, last]);

  const { files, isRunning } = snapshot;
  const file = files.find(({ id }) => id === opened);
  if (file?.state.status === 'done') {
    return (
      <div className={styles.opened}>
        <button
          type="button"
          onClick={() => {
            setLast(opened);
            setOpened(null);
          }}
        >
          Back to all {count(files.length, 'file')}
        </button>
        <OpenedFile key={file.id} file={file.file} result={file.state.result} />
      </div>
    );
  }

  const leftOut = describeLeftOut(picked);
  const done = files.filter((listed) => worstOf(listed) !== null).length;
  const reading = files.filter(({ state }) => state.status === 'reading');
  return (
    <div ref={top}>
      <section aria-labelledby="files-heading">
        <div className={result.head} data-worst={files[0] && worstOf(files[0])}>
          <WorstCounts files={files} />
          <div className={result.identity}>
            <div className={result.title}>
              <h2 id="files-heading" tabIndex={-1}>
                {count(files.length, 'file')}
              </h2>
              <div className={result.actions}>
                {done < files.length && (
                  <button type="button" onClick={isRunning ? scan.stop : scan.start}>
                    {isRunning ? 'Cancel' : 'Scan the rest'}
                  </button>
                )}
                {!isRunning && done > 0 && (
                  <button
                    type="button"
                    onClick={() => saveFile(overviewCsv(files), 'jar-scanner-files.csv')}
                  >
                    Save list as CSV
                  </button>
                )}
                <button type="button" onClick={onClose}>
                  Scan other files
                </button>
              </div>
            </div>
            <p className={result.headline}>{describeMany(snapshot)}</p>
            {done < files.length && (
              <div className={styles.progress}>
                <progress aria-label="Files read" value={done} max={files.length} />
                <p className="hint">
                  {isRunning
                    ? `Reading ${reading.map((listed) => displayText(listed.file.name)).join(', ')}`
                    : 'Stopped. What was read stays in the list.'}
                </p>
              </div>
            )}
            <p className="hint">{limitsNote}</p>
            {leftOut && <p className="hint">{leftOut}</p>}
          </div>
        </div>
        <FileRows files={files} onOpen={setOpened} />
        <p className={`hint ${styles.note}`}>
          Open a file for its findings. The results stay in the memory of this page until you scan
          other files, reload or close it. The files are not kept: when you look at the code or the
          contents of one, it is read again. Modrinth and VirusTotal are only asked about a file
          that you open, when you press the button there.
        </p>
      </section>
    </div>
  );
}
