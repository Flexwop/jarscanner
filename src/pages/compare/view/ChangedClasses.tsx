import { useId, useState } from 'react';
import type {
  ChangedClass,
  ClassFilter,
  Difference,
  MemberChange,
} from '../../../scan/compare/protocol';
import { CodeToggle } from '../../scanner/contents/CodeToggle';
import { PagedList } from '../../scanner/contents/PagedList';
import { SearchField } from '../../scanner/contents/SearchField';
import { useAnswer } from '../../scanner/contents/useReply';
import { displayText } from '../../scanner/displayText';
import { methodName, typeName } from '../../scanner/methodName';
import { formatNumber } from '../../scanner/numbers';
import type { Answers } from './answers';
import { describeParts } from './describeComparison';
import own from './Comparison.module.css';

const filters: readonly [ClassFilter, string][] = [
  ['main', 'All but those only built again'],
  ['initialiser', 'With a new or different static initialiser'],
  ['changed', 'Changed'],
  ['added', 'New'],
  ['removed', 'Gone'],
  ['moved', 'Only renamed'],
  ['unclear', 'Could not be compared'],
  ['rebuilt', 'Only built again'],
];

const changeNames: Record<ChangedClass['change'], string> = {
  ...{ changed: 'Changed', added: 'New', removed: 'Gone', moved: 'Renamed' },
  ...{ unclear: 'Not compared', rebuilt: 'Built again' },
};

interface ChangedClassesProps {
  difference: Difference;
  answers: Answers;
}

export function ChangedClasses({ difference, answers }: ChangedClassesProps) {
  const [{ query, filter, from }, setSearch] = useState<{
    query: string;
    filter: ClassFilter;
    from: number;
  }>({ query: '', filter: 'main', from: 0 });
  const page = useAnswer(answers.classes, { type: 'changed-classes', query, filter, from });
  const select = useId();
  const { classes, initialisers } = difference;
  const countOf = (name: ClassFilter) =>
    name === 'main' ? null : name === 'initialiser' ? initialisers : classes[name];
  return (
    <>
      <p className="hint">
        Classes with a new or different static initialiser come first. The order of the constants,
        line numbers and names for debuggers are not compared.
      </p>
      <p className={own.filter}>
        <label htmlFor={select}>Show</label>{' '}
        <select
          id={select}
          value={filter}
          onChange={(event) => {
            const next = filters.find(([name]) => name === event.target.value)?.[0] ?? 'main';
            setSearch((last) => ({ ...last, filter: next, from: 0 }));
          }}
        >
          {filters
            .filter(([name]) => name === filter || countOf(name) !== 0)
            .map(([name, text]) => {
              const number = countOf(name);
              return (
                <option key={name} value={name}>
                  {text}
                  {number !== null && ` (${formatNumber(number)})`}
                </option>
              );
            })}
        </select>
      </p>
      <SearchField
        label="Search the paths"
        onSearch={(next) => setSearch((last) => ({ ...last, query: next, from: 0 }))}
      />
      <PagedList
        page={page}
        what={{ one: 'class', many: 'classes' }}
        onPage={(next) => setSearch((last) => ({ ...last, from: next }))}
        keyOf={({ entry, entryBefore }) => `${entry} ${entryBefore}`}
        describe={(item) => <ClassItem item={item} answers={answers} />}
      />
    </>
  );
}

function ClassItem({ item, answers }: { item: ChangedClass; answers: Answers }) {
  const { change, path, was, entry, entryBefore, parts, members, moreMembers } = item;
  const target = entry ?? entryBefore;
  const name = <code>{displayText(path)}</code>;
  return (
    <>
      <span className={own.change} data-change={change}>
        {changeNames[change]}
      </span>{' '}
      {target === null ? (
        name
      ) : (
        <CodeToggle
          contents={entry === null ? answers.first : answers.second}
          target={{ entry: target }}
          heading="h4"
        >
          {name}
        </CodeToggle>
      )}
      {was !== null && (
        <>
          , was <code>{displayText(was)}</code>
        </>
      )}
      {(parts.length > 0 || members.length > 0) && (
        <ul className={own.members}>
          {parts.length > 0 && <li>Different: {describeParts(parts)}</li>}
          {members.map((member, index) => (
            <li key={index}>
              <Member {...{ member, item, answers }} />
            </li>
          ))}
          {moreMembers > 0 && <li>and {formatNumber(moreMembers)} more</li>}
        </ul>
      )}
    </>
  );
}

const memberTexts: Record<MemberChange['change'], [method: string, field: string]> = {
  added: ['New method', 'New field'],
  removed: ['Method gone', 'Field gone'],
  changed: ['Changed method', 'Changed field'],
  declared: [
    'Same code, other modifiers or annotations',
    'Other modifiers, constant or annotations',
  ],
};

interface MemberProps {
  member: MemberChange;
  item: ChangedClass;
  answers: Answers;
}

function Member({ member, item: { path, was }, answers }: MemberProps) {
  const { change, isField, name, descriptor, offset, offsetBefore } = member;
  const shown = isField ? `${typeName(descriptor)} ${name}` : methodName(name + descriptor);
  const label = memberTexts[change][isField ? 1 : 0];
  const code = <code>{displayText(shown)}</code>;
  const nameBefore = member.was ?? name;
  const renamed = member.was !== null && ` (was ${displayText(member.was)})`;
  if (isField || change === 'declared') {
    return (
      <>
        {label}: {code}
        {renamed}
      </>
    );
  }
  const note = 'The first difference';
  const inSecond = { path, method: name + descriptor, offset, note };
  const inFirst = {
    ...{ path: was ?? path, method: nameBefore + descriptor, offset: offsetBefore, note },
  };
  const isGone = change === 'removed';
  return (
    <>
      {label}:{' '}
      <CodeToggle
        contents={isGone ? answers.first : answers.second}
        target={isGone ? inFirst : inSecond}
        heading="h4"
      >
        {code}
      </CodeToggle>
      {renamed}
      {change === 'changed' && (
        <>
          <br />
          <CodeToggle contents={answers.first} target={inFirst} heading="h4">
            Show it in the first file
            <span className="visually-hidden">: {displayText(shown)}</span>
          </CodeToggle>
        </>
      )}
    </>
  );
}
