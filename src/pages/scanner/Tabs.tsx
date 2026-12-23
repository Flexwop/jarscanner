import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import styles from './Result.module.css';

export interface Tab {
  name: string;
  note?: string;
  panel: ReactNode;
}

/**
 * https://www.w3.org/WAI/ARIA/apg/patterns/tabs/
 * Panels stay mounted once opened.
 */
export function Tabs({ label, tabs }: { label: string; tabs: readonly Tab[] }) {
  const id = useId();
  const [current, setCurrent] = useState(0);
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set([0]));
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function open(index: number) {
    setCurrent(index);
    setOpened((last) => new Set(last).add(index));
  }
  function onKeyDown(event: KeyboardEvent) {
    const targets: Partial<Record<string, number>> = {
      ArrowRight: (current + 1) % tabs.length,
      ArrowLeft: (current + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    open(next);
    buttons.current[next]?.focus();
  }

  return (
    <>
      <div role="tablist" aria-label={label} className={styles.tabs}>
        {tabs.map(({ name, note }, index) => (
          <button
            key={name}
            ref={(button) => {
              buttons.current[index] = button;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={index === current}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={index === current ? 0 : -1}
            onClick={() => open(index)}
            onKeyDown={onKeyDown}
          >
            {name} {note && <span className={styles.tabNote}>{note}</span>}
          </button>
        ))}
      </div>
      {tabs.map(({ name, panel }, index) => (
        <div
          key={name}
          role="tabpanel"
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          tabIndex={0}
          hidden={index !== current}
          className={styles.tabPanel}
        >
          {opened.has(index) && panel}
        </div>
      ))}
    </>
  );
}
