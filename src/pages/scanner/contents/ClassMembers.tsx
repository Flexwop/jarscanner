import { useState, type ReactNode } from 'react';
import type { ClassItem, MemberItem } from '../../../scan/contents/protocol';
import { displayText } from '../displayText';
import { typeName } from '../methodName';
import type { Contents } from './contentsClient';
import { PagedList } from './PagedList';
import { ScrollBox } from './ScrollBox';
import { methodSignature } from './signature';
import { useReply } from './useReply';
import styles from './Contents.module.css';

interface ClassMembersProps {
  contents: Contents;
  item: ClassItem;
  onMethod: (number: number) => void;
}

export function ClassMembers({ contents, item, onMethod }: ClassMembersProps) {
  return (
    <ScrollBox name={`Methods and fields of ${displayText(item.name)}`}>
      <Members
        contents={contents}
        entry={item.entry}
        kind="methods"
        describe={(member) => (
          <>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => onMethod(member.number)}
            >
              <code>{displayText(methodSignature(member))}</code>
            </button>
            {member.detail === null && ' (no code)'}
          </>
        )}
      />
      <Members
        contents={contents}
        entry={item.entry}
        kind="fields"
        describe={({ modifiers, name, descriptor, detail }) => (
          <code>
            {displayText([modifiers, typeName(descriptor), name].filter(Boolean).join(' '))}
            {detail !== null && ` = ${displayText(detail)}`}
          </code>
        )}
      />
    </ScrollBox>
  );
}

const names = {
  methods: { one: 'method', many: 'methods' },
  fields: { one: 'field', many: 'fields' },
};

interface MembersProps {
  contents: Contents;
  entry: number;
  kind: 'methods' | 'fields';
  describe: (member: MemberItem) => ReactNode;
}

function Members({ contents, entry, kind, describe }: MembersProps) {
  const [from, setFrom] = useState(0);
  const page = useReply(contents, { type: 'members', entry, members: kind, from });
  return (
    <PagedList
      page={page}
      what={names[kind]}
      onPage={setFrom}
      keyOf={({ number }) => number}
      describe={describe}
    />
  );
}
