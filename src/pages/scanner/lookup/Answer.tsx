import type { ReactNode } from 'react';
import styles from './Lookup.module.css';

interface AnswerProps {
  // known: the service has the file, which is no verdict and must not look like one
  // flagged: others say something against it
  // failed: no answer
  kind: 'known' | 'unknown' | 'flagged' | 'failed';
  title: ReactNode;
  children?: ReactNode;
}

export function Answer({ kind, title, children }: AnswerProps) {
  return (
    <div className={`${styles.answer} ${styles[kind]}`}>
      <p className={styles.answerTitle}>{title}</p>
      {children && <div className={styles.answerText}>{children}</div>}
    </div>
  );
}
