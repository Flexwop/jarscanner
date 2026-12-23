import { useEffect, useId, useRef, type ReactNode } from 'react';
import styles from './Contents.module.css';

interface ViewFrameProps {
  title: string;
  heading: 'h4' | 'h5';
  what: 'class' | 'text';
  isReady: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function ViewFrame(props: ViewFrameProps) {
  const { title, heading: Heading, what, isReady, onClose, children } = props;
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (isReady) heading.current?.focus();
  }, [isReady]);
  return (
    <section className={styles.class} aria-labelledby={headingId}>
      <div className={styles.head}>
        <Heading id={headingId} ref={heading} tabIndex={-1}>
          {title}
        </Heading>
        <button type="button" onClick={onClose}>
          Close <span className="visually-hidden">{what}</span>
        </button>
      </div>
      {children}
    </section>
  );
}
