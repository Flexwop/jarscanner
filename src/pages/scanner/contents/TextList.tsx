import { useId, useState } from 'react';
import type { TextItem } from '../../../scan/contents/protocol';
import { count, formatNumber } from '../numbers';
import { Place } from '../Place';
import { CodeToggle } from './CodeToggle';
import type { Contents } from './contentsClient';
import { PagedList } from './PagedList';
import { SearchField } from './SearchField';
import { TextView } from './TextView';
import { Toggle } from './Toggle';
import { useReply } from './useReply';
import styles from './Contents.module.css';

export function TextList({ contents }: { contents: Contents }) {
  const [{ query, hidden, from }, setSearch] = useState({ query: '', hidden: false, from: 0 });
  const page = useReply(contents, { type: 'texts', query, hidden, from });
  const checkbox = useId();
  return (
    <>
      <SearchField
        label="Search the texts"
        onSearch={(next) => setSearch((last) => ({ ...last, query: next, from: 0 }))}
      />
      <p className={styles.option}>
        <input
          id={checkbox}
          type="checkbox"
          checked={hidden}
          onChange={(event) => {
            const { checked } = event.target;
            setSearch((last) => ({ ...last, hidden: checked, from: 0 }));
          }}
        />{' '}
        <label htmlFor={checkbox}>Only texts that were hidden in the file</label>
      </p>
      {page?.incomplete && (
        <p className="warning">
          Warning: There are more texts than this page keeps, so the list is not complete.
        </p>
      )}
      <PagedList
        page={page}
        what={{ one: 'text', many: 'texts' }}
        onPage={(next) => setSearch((last) => ({ ...last, from: next }))}
        keyOf={({ text, path, method, offset }) => `${path} ${method} ${offset} ${text}`}
        describe={(item, number) => <TextEntry {...{ contents, item, number }} />}
      />
    </>
  );
}

interface TextEntryProps {
  contents: Contents;
  item: TextItem;
  number: number;
}

export function TextEntry({ contents, item, number }: TextEntryProps) {
  const { text, from: source, count: places, ...place } = item;
  return (
    <>
      <Place
        place={{
          ...place,
          ...{ kind: 'text', found: text },
          ...(source !== null && { from: source }),
        }}
      />
      {places > 1 && `, and ${count(places - 1, 'more place', 'more places')}`}
      <br />
      {place.method === null && !/\.class\/?$/.test(place.path) ? (
        <Toggle
          view={(onClose) => (
            <TextView
              contents={contents}
              target={{ path: place.path }}
              found={text}
              heading="h4"
              onClose={onClose}
            />
          )}
        >
          Show file <span className="visually-hidden">of text {formatNumber(number)}</span>
        </Toggle>
      ) : (
        <CodeToggle contents={contents} target={place} heading="h4">
          Show code <span className="visually-hidden">of text {formatNumber(number)}</span>
        </CodeToggle>
      )}
    </>
  );
}
