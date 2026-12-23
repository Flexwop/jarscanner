import { useRef } from 'react';
import { displayText } from '../scanner/displayText';
import { formatBytes } from '../scanner/numbers';
import styles from './Compare.module.css';

interface FileSlotProps {
  slot: 0 | 1;
  file: File | null;
  isDraggedOver: boolean;
  onFile: (file: File) => void;
}

const texts = [
  {
    title: 'First file: the original or older one',
    hint: 'For example the mod as its author offers it on Modrinth, CurseForge or GitHub.',
  },
  {
    title: 'Second file: the other or newer one',
    hint: 'For example the copy you were sent, or the update.',
  },
] as const;

/** file input is hidden, it can't show the name of a dropped or swapped file */
export function FileSlot({ slot, file, isDraggedOver, onFile }: FileSlotProps) {
  const input = useRef<HTMLInputElement>(null);
  const { title, hint } = texts[slot];
  const id = `compare-file-${slot}`;
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      data-file-slot={slot}
      className={[styles.slot, file && styles.filled, isDraggedOver && styles.dragging]
        .filter(Boolean)
        .join(' ')}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <p className={styles.chosen}>
        {file ? (
          <>
            <strong>{displayText(file.name)}</strong>{' '}
            <span className="hint">{formatBytes(file.size)}</span>
          </>
        ) : (
          'Drop a jar file here or choose one.'
        )}
      </p>
      <button type="button" aria-describedby={`${id}-hint`} onClick={() => input.current?.click()}>
        {file ? 'Choose another' : 'Choose file'}
        <span className="visually-hidden"> for the {slot === 0 ? 'first' : 'second'} file</span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={title}
        data-testid={id}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen) onFile(chosen);
          // so picking the same file again fires change
          event.target.value = '';
        }}
      />
      <p className="hint" id={`${id}-hint`}>
        {isDraggedOver ? 'Release to use this file.' : hint}
      </p>
    </div>
  );
}
