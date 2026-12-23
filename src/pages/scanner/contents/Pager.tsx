import type { Page } from '../../../scan/contents/protocol';
import { count, formatNumber } from '../numbers';
import styles from './Contents.module.css';

export interface ListName {
  one: string;
  many: string;
}

interface PagerProps {
  page: Page<unknown>;
  what: ListName;
  isRepeated?: boolean;
  onPage: (from: number) => void;
}

// same as in scan/contents/jarContents.ts
const perPage = 100;

export function Pager({ page, what, isRepeated, onPage }: PagerProps) {
  const { from, items, total } = page;
  const end = from + items.length;
  const isWhole = items.length === total;
  // aria-disabled instead of disabled, which would lose focus
  const button = (name: string, target: number, isOff: boolean) => (
    <button
      type="button"
      aria-disabled={isOff}
      onClick={() => {
        if (!isOff) onPage(target);
      }}
    >
      {name} <span className="visually-hidden">{what.many}</span>
    </button>
  );
  return (
    <div className={styles.pager}>
      <p aria-live={isRepeated ? undefined : 'polite'}>
        {isWhole
          ? count(total, what.one, what.many)
          : `${formatNumber(from + 1)} to ${formatNumber(end)} of ${formatNumber(total)} ${what.many}`}
      </p>
      {!isWhole && (
        <>
          {button('Previous', Math.max(0, from - perPage), from === 0)}
          {button('Next', end, end >= total)}
        </>
      )}
    </div>
  );
}
