import type { ReactNode } from 'react';
import styles from './Result.module.css';

const maxOpen = 4;

export function LongList({ items, summary }: { items: ReactNode[]; summary: string }) {
  if (items.length === 0) return null;
  const list = (
    <ul className={styles.items}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
  if (items.length <= maxOpen) return list;
  return (
    <details>
      <summary>{summary}</summary>
      {list}
    </details>
  );
}
