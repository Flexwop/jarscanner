import { useState, type ReactNode } from 'react';
import type { Contents } from './contentsClient';
import { AddressList } from './AddressList';
import { EntryList } from './EntryList';
import { TextList } from './TextList';
import styles from './Contents.module.css';

export function ContentsLists({ contents }: { contents: Contents }) {
  return (
    <>
      <p className="hint">
        What is in the file, whether a rule matched it or not. A class opens as a list of its
        instructions, about as the Java tool javap prints them. They are not turned back into source
        code. Texts such as settings open as they are.
      </p>
      <OnOpen summary="List of entries" startsOpen>
        <EntryList contents={contents} />
      </OnOpen>
      <OnOpen summary="Addresses in the code">
        <AddressList contents={contents} />
      </OnOpen>
      <OnOpen summary="Texts in the code">
        <TextList contents={contents} />
      </OnOpen>
    </>
  );
}

interface OnOpenProps {
  summary: string;
  startsOpen?: boolean;
  children: ReactNode;
}

function OnOpen({ summary, startsOpen = false, children }: OnOpenProps) {
  const [wasOpened, setOpened] = useState(startsOpen);
  return (
    <details
      className={styles.group}
      open={startsOpen}
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary>{summary}</summary>
      {wasOpened && children}
    </details>
  );
}
