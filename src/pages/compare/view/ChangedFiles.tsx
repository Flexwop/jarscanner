import { useState } from 'react';
import type { ChangedFile } from '../../../scan/compare/protocol';
import { PagedList } from '../../scanner/contents/PagedList';
import { SearchField } from '../../scanner/contents/SearchField';
import { TextView } from '../../scanner/contents/TextView';
import { Toggle } from '../../scanner/contents/Toggle';
import { useAnswer } from '../../scanner/contents/useReply';
import { displayText } from '../../scanner/displayText';
import { count, formatBytes } from '../../scanner/numbers';
import type { Answers } from './answers';
import own from './Comparison.module.css';

const changeNames: Record<ChangedFile['change'], string> = {
  ...{ changed: 'Changed', added: 'New', removed: 'Gone', moved: 'Renamed' },
  unclear: 'Not compared',
};

export function ChangedFiles({ answers }: { answers: Answers }) {
  const [{ query, from }, setSearch] = useState({ query: '', from: 0 });
  const page = useAnswer(answers.files, { type: 'changed-files', query, from });
  return (
    <>
      <p className="hint">
        Files that are not classes. A jar inside the jar is compared with the one of the same name,
        whatever version is in the name. What is in a jar that only one of the files has is not
        listed.
      </p>
      <SearchField
        label="Search the paths"
        onSearch={(next) => setSearch({ query: next, from: 0 })}
      />
      <PagedList
        page={page}
        what={{ one: 'file', many: 'files' }}
        onPage={(next) => setSearch((last) => ({ ...last, from: next }))}
        keyOf={({ entry, entryBefore }) => `${entry} ${entryBefore}`}
        describe={(item) => <FileItem item={item} answers={answers} />}
      />
    </>
  );
}

function FileItem({ item, answers }: { item: ChangedFile; answers: Answers }) {
  const { change, path, was, entry, entryBefore, isText, size, sizeBefore, inside } = item;
  const name = <code>{displayText(path)}</code>;
  const view = (side: 'first' | 'second', number: number) => (onClose: () => void) => (
    <TextView contents={answers[side]} target={{ entry: number }} heading="h4" onClose={onClose} />
  );
  const sizes = [sizeBefore, size].filter((value) => value !== null).map(formatBytes);
  return (
    <>
      <span className={own.change} data-change={change}>
        {changeNames[change]}
      </span>{' '}
      {isText && entry !== null ? (
        <Toggle view={view('second', entry)}>{name}</Toggle>
      ) : isText && entryBefore !== null ? (
        <Toggle view={view('first', entryBefore)}>{name}</Toggle>
      ) : (
        name
      )}
      {was !== null && (
        <>
          , was <code>{displayText(was)}</code>
        </>
      )}
      , {[...new Set(sizes)].join(' → ')}
      {inside !== null && `, with ${count(inside, 'entry', 'entries')}`}
      {isText && change === 'changed' && entryBefore !== null && (
        <>
          <br />
          <Toggle view={view('first', entryBefore)}>
            Show it in the first file
            <span className="visually-hidden">: {displayText(path)}</span>
          </Toggle>
        </>
      )}
    </>
  );
}
