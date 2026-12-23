import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { defaultLimits } from '../../scan/limits';
import { droppedSelection, isSingleFile, type Selection } from './many/selection';
import { formatBytes } from './numbers';
import styles from './Scanner.module.css';

interface FileFieldProps {
  input: RefObject<HTMLInputElement | null>;
  error: string | null;
  isHidden: boolean;
  onFile: (file: File) => void;
  onMany: (selection: Selection) => void;
}

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

export function FileField({ input, error, isHidden, onFile, onMany }: FileFieldProps) {
  const [dragging, setDragging] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);

  const choose = useCallback(
    (selection: Selection) => {
      const file = selection.files[0];
      if (file && isSingleFile(selection)) onFile(file);
      else if (file || selection.entries.length > 0) onMany(selection);
    },
    [onFile, onMany],
  );

  // on the window, otherwise a missed drop opens or saves the file
  useEffect(() => {
    function onDragOver(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    }
    function onDragLeave(event: DragEvent) {
      // null = left the window, not just an element
      if (event.relatedTarget === null) setDragging(false);
    }
    function onDrop(event: DragEvent) {
      if (!event.dataTransfer || !hasFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      const selection = droppedSelection(event.dataTransfer);
      if (input.current && isSingleFile(selection)) input.current.files = event.dataTransfer.files;
      choose(selection);
    }
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [input, choose]);

  const hint = `Everything stays on your computer, even if your browser calls choosing a folder an upload. Up to ${formatBytes(defaultLimits.fileBytes)} for each file. The scan starts right away.`;
  return (
    <>
      <div
        className={dragging ? `${styles.field} ${styles.dragging}` : styles.field}
        hidden={isHidden}
      >
        <label className={styles.label} htmlFor="jar-file">
          Drop a jar file here or choose one
        </label>
        <input
          ref={input}
          type="file"
          multiple
          id="jar-file"
          aria-describedby={error ? 'jar-file-hint jar-file-error' : 'jar-file-hint'}
          aria-invalid={error ? true : undefined}
          // so picking the same file again scans it again
          onClick={(event) => {
            event.currentTarget.value = '';
          }}
          onChange={(event) => {
            choose({ files: [...(event.target.files ?? [])], entries: [] });
          }}
        />
        <p>Several files or a whole mods or plugins folder work too.</p>
        <button type="button" onClick={() => folderInput.current?.click()}>
          Choose a folder
        </button>
        <input
          ref={folderInput}
          type="file"
          webkitdirectory=""
          hidden
          aria-label="Folder with jar files"
          data-testid="jar-folder"
          onChange={(event) => {
            onMany({ files: [...(event.target.files ?? [])], entries: [] });
            event.target.value = '';
          }}
        />
        <p className="hint" id="jar-file-hint">
          {dragging ? releaseText : hint}
        </p>
      </div>
      {isHidden && dragging && <p className={styles.release}>{releaseText}</p>}
      {error && (
        <p className="error" id="jar-file-error">
          Error: {error}
        </p>
      )}
    </>
  );
}

const releaseText = 'Release to scan.';
