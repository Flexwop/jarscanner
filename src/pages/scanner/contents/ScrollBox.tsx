import type { ReactNode } from 'react';
import styles from './Contents.module.css';

/** focusable, or the keyboard can't scroll it */
export function ScrollBox({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={name} tabIndex={0} className={styles.scroll}>
      {children}
    </div>
  );
}

/** only moves the page if the box is out of view */
export function scrollInBox(element: HTMLElement): void {
  const box = element.closest<HTMLElement>('[role="region"]');
  if (!box) return;
  const distance = element.getBoundingClientRect().top - box.getBoundingClientRect().top;
  box.scrollTop += distance - (box.clientHeight - element.offsetHeight) / 2;
  box.scrollIntoView({ block: 'nearest' });
}
