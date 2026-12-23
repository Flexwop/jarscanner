import { useState } from 'react';
import { displayText } from '../displayText';
import { formatBytes } from '../numbers';
import { CodeToggle } from './CodeToggle';
import type { Contents } from './contentsClient';
import { TextView } from './TextView';
import { Toggle } from './Toggle';
import { PagedList } from './PagedList';
import { SearchField } from './SearchField';
import { useReply } from './useReply';

export function EntryList({ contents }: { contents: Contents }) {
  const [{ query, from }, setSearch] = useState({ query: '', from: 0 });
  const page = useReply(contents, { type: 'entries', query, from });
  return (
    <>
      <SearchField
        label="Search the paths"
        onSearch={(next) => setSearch({ query: next, from: 0 })}
      />
      <PagedList
        page={page}
        what={{ one: 'entry', many: 'entries' }}
        onPage={(next) => setSearch((last) => ({ ...last, from: next }))}
        keyOf={({ entry }) => entry}
        describe={({ entry, path, size, isClass, isText }) => {
          const name = <code>{displayText(path)}</code>;
          if (isClass) {
            return (
              <CodeToggle contents={contents} target={{ entry }} heading="h4">
                {name}
              </CodeToggle>
            );
          }
          const view = (onClose: () => void) => (
            <TextView contents={contents} target={{ entry }} heading="h4" onClose={onClose} />
          );
          return (
            <>
              {isText ? <Toggle view={view}>{name}</Toggle> : name}
              {!path.endsWith('/') && `, ${formatBytes(size)}`}
            </>
          );
        }}
      />
    </>
  );
}
