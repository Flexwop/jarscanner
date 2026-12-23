import { useState, type ReactNode } from 'react';
import styles from './Contents.module.css';

interface ToggleProps {
  view: (onClose: () => void) => ReactNode;
  children: ReactNode;
}

export function Toggle({ view, children }: ToggleProps) {
  const [isOpen, setOpen] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button
        ref={setButton}
        type="button"
        className={styles.textButton}
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
      >
        {children}
      </button>
      {isOpen &&
        view(() => {
          setOpen(false);
          button?.focus();
        })}
    </>
  );
}
