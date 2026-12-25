import { useState } from 'react';
import { addressKind } from '../../../scan/contents/addressKind';
import type { Contents } from './contentsClient';
import { PagedList } from './PagedList';
import { SearchField } from './SearchField';
import { TextEntry } from './TextList';
import { useReply } from './useReply';

export function AddressList({ contents }: { contents: Contents }) {
  const [{ query, from }, setSearch] = useState({ query: '', from: 0 });
  const page = useReply(contents, { type: 'addresses', query, from });
  return (
    <>
      <p className="hint">
        Web addresses and public IP addresses written in the classes and text files, hidden ones
        first. Libraries name many ordinary ones. An address that the code builds from parts can be
        missing. They are not links, so do not open one you do not know.
      </p>
      <SearchField
        label="Search the addresses"
        onSearch={(next) => setSearch({ query: next, from: 0 })}
      />
      {page?.incomplete && (
        <p className="warning">
          Warning: There are more texts than this page keeps, so the list is not complete.
        </p>
      )}
      <PagedList
        page={page}
        what={{ one: 'address', many: 'addresses' }}
        onPage={(next) => setSearch((last) => ({ ...last, from: next }))}
        keyOf={({ text, path, method, offset }) => `${path} ${method} ${offset} ${text}`}
        describe={(item, number) => {
          const kind = addressKind(item.text);
          return (
            <>
              {kind && <strong>{kind}: </strong>}
              <TextEntry {...{ contents, item, number }} />
            </>
          );
        }}
      />
    </>
  );
}
