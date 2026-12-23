import { useState } from 'react';
import type { Difference } from '../../../scan/compare/protocol';
import { PagedList } from '../../scanner/contents/PagedList';
import { SearchField } from '../../scanner/contents/SearchField';
import { TextEntry } from '../../scanner/contents/TextList';
import { useAnswer } from '../../scanner/contents/useReply';
import { displayText } from '../../scanner/displayText';
import { LongList } from '../../scanner/LongList';
import { formatNumber } from '../../scanner/numbers';
import type { Answers } from './answers';

interface NewTextsProps {
  difference: Difference;
  answers: Answers;
}

export function NewTexts({ difference: { addresses }, answers }: NewTextsProps) {
  const [{ query, from }, setSearch] = useState({ query: '', from: 0 });
  const page = useAnswer(answers.texts, { type: 'new-texts', query, from });
  const items = addresses.items.map(({ address, path }) => (
    <>
      <code>{displayText(address)}</code>
      <br />
      in {displayText(path)}
    </>
  ));
  const left = addresses.total - items.length;
  if (left > 0) items.push(<>and {formatNumber(left)} more</>);
  return (
    <>
      <h3>New addresses</h3>
      {items.length === 0 ? (
        <p>None in the code or in the text files.</p>
      ) : (
        <LongList items={items} summary={`Show all ${formatNumber(addresses.total)}`} />
      )}
      <h3>New texts in the code</h3>
      <p className="hint">Also those that were hidden and could be worked out.</p>
      {page?.incomplete && (
        <p className="warning">
          Warning: There are more texts than this page keeps, so some of these may be in both files.
        </p>
      )}
      <SearchField
        label="Search the texts"
        onSearch={(next) => setSearch({ query: next, from: 0 })}
      />
      <PagedList
        page={page}
        what={{ one: 'text', many: 'texts' }}
        onPage={(next) => setSearch((last) => ({ ...last, from: next }))}
        keyOf={({ text, path, method, offset }) => `${path} ${method} ${offset} ${text}`}
        describe={(item, number) => <TextEntry contents={answers.second} {...{ item, number }} />}
      />
    </>
  );
}
