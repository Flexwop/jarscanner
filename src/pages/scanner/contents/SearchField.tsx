import { useEffect, useId, useRef } from 'react';
import styles from './Contents.module.css';

const pauseMs = 200;

interface SearchFieldProps {
  label: string;
  onSearch: (query: string) => void;
}

export function SearchField({ label, onSearch }: SearchFieldProps) {
  const id = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className={styles.search}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        spellCheck={false}
        maxLength={200}
        onChange={(event) => {
          const query = event.target.value;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onSearch(query), pauseMs);
        }}
      />
    </div>
  );
}
