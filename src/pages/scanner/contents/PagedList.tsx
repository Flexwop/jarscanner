import { useRef, type Key, type ReactNode } from 'react';
import type { Page } from '../../../scan/contents/protocol';
import { Pager, type ListName } from './Pager';
import styles from './Contents.module.css';

interface PagedListProps<Item> {
  // as from useReply
  page: Page<Item> | null | undefined;
  what: ListName;
  onPage: (from: number) => void;
  keyOf: (item: Item) => Key;
  // `number` counts from 1 over the whole list
  describe: (item: Item, number: number) => ReactNode;
}

const longList = 20;

export function PagedList<Item>({ page, what, onPage, keyOf, describe }: PagedListProps<Item>) {
  const list = useRef<HTMLUListElement>(null);
  if (page === undefined) return <p>Reading the list.</p>;
  if (page === null) return <p className="error">Error: The list could not be read.</p>;
  const isPart = page.items.length < page.total;
  return (
    <>
      <Pager page={page} what={what} onPage={onPage} />
      {page.total > 0 && (
        <ul className={styles.list} ref={list} tabIndex={-1} aria-label={what.many}>
          {page.items.map((item, index) => (
            <li key={keyOf(item)}>{describe(item, page.from + index + 1)}</li>
          ))}
        </ul>
      )}
      {isPart && page.items.length > longList && (
        <Pager
          page={page}
          what={what}
          isRepeated
          onPage={(from) => {
            onPage(from);
            list.current?.focus({ preventScroll: true });
            list.current?.scrollIntoView();
          }}
        />
      )}
    </>
  );
}
