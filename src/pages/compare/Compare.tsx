import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '../../router/Link';
import { defaultLimits } from '../../scan/limits';
import { formatBytes } from '../scanner/numbers';
import { CompareNotes } from './CompareNotes';
import { FileSlot } from './FileSlot';
import { keepForComparison, keptFile } from './kept';
import { describeProgress, useCompare } from './useCompare';
import { useDrop } from './useDrop';
import styles from './Compare.module.css';

type Files = readonly [first: File | null, second: File | null];

export default function Compare() {
  const { state, announcement, start, reset } = useCompare();
  // a file you just scanned is the suspicious one, so it goes second
  const [files, setFiles] = useState<Files>(() => [null, keptFile()]);
  const [error, setError] = useState<string | null>(null);
  const boxes = useRef<HTMLDivElement>(null);
  useEffect(() => keepForComparison(null), []);

  const use = useCallback(
    ([first, second]: Files) => {
      setFiles([first, second]);
      setError(null);
      if (first && second) start([first, second]);
      else reset('idle');
    },
    [start, reset],
  );
  const onDrop = useCallback(
    (dropped: File[], slot: number | null) => {
      const [first, second] = dropped;
      if (!first) return;
      if (dropped.length > 2) return setError('Drop one file, or both files at once.');
      if (second) return use([first, second]);
      const target = slot ?? files.indexOf(null);
      if (target < 0) return setError('Drop the file on one of the two boxes.');
      use(target === 0 ? [first, files[1]] : [files[0], first]);
    },
    [files, use],
  );
  const over = useDrop(onDrop);
  // the button that had focus is gone
  const focusBoxes = () => boxes.current?.querySelector('button')?.focus();

  const [first, second] = files;
  return (
    <>
      <div ref={boxes} className={styles.slots}>
        <FileSlot
          slot={0}
          file={first}
          isDraggedOver={over === 0}
          onFile={(file) => use([file, second])}
        />
        <FileSlot
          slot={1}
          file={second}
          isDraggedOver={over === 1}
          onFile={(file) => use([first, file])}
        />
      </div>
      <div className={styles.actions}>
        {(first ?? second) && (
          <>
            <button type="button" onClick={() => use([second, first])}>
              Swap the files
            </button>
            <button
              type="button"
              onClick={() => {
                use([null, null]);
                focusBoxes();
              }}
            >
              Start over
            </button>
          </>
        )}
        <p className="hint">
          Both files stay on your computer. Up to {formatBytes(defaultLimits.fileBytes)} each. It
          starts when both are chosen.
        </p>
      </div>
      <noscript>
        <p className="error">Error: The comparison needs JavaScript, which is switched off.</p>
      </noscript>
      {error && <p className="error">Error: {error}</p>}
      {state.status === 'failed' && <p className="error">Error: {state.message}</p>}
      <p className="visually-hidden" role="status">
        {error ? `Error: ${error}` : announcement}
      </p>
      {state.status === 'working' && (
        <div className={styles.progress}>
          <label htmlFor="compare-progress">
            {state.progress ? describeProgress(state.progress) : 'Opening the files.'}
          </label>
          <progress id="compare-progress" value={fraction(state.progress)} max={1} />
          <button
            type="button"
            onClick={() => {
              reset('cancelled');
              focusBoxes();
            }}
          >
            Cancel
          </button>
        </div>
      )}
      {(state.status === 'cancelled' || state.status === 'failed') && first && second && (
        <p>
          {state.status === 'cancelled' && 'Comparison cancelled. '}
          <button type="button" onClick={() => start([first, second])}>
            Compare again
          </button>
        </p>
      )}
      {state.status === 'done' && (
        <div className={styles.result}>
          <state.View files={state.files} result={state.result} answers={state.answers} />
        </div>
      )}
      <CompareNotes />
      <p>
        How it is compared, and what cannot be told apart, is on{' '}
        <Link href="/how-it-works/#compare">How it works</Link>.
      </p>
    </>
  );
}

function fraction(progress: { step?: number; done: number; total: number } | null): number {
  if (!progress) return 0;
  const { step = 0, done, total } = progress;
  return (step + (total > 0 ? done / total : 0)) / 3;
}
