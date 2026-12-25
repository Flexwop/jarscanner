import { displayText } from '../displayText';
import type { Contents } from './contentsClient';
import { ScrollBox } from './ScrollBox';
import { useReply } from './useReply';
import styles from './Contents.module.css';

interface JavaCodeProps {
  contents: Contents;
  entry: number;
  method: number;
  mark: number | null;
}

export function JavaCode({ contents, entry, method, mark }: JavaCodeProps) {
  const page = useReply(contents, { type: 'java', entry, method });
  if (page === undefined) return <p>Reading the method.</p>;
  if (page === null) return <p className="error">Error: This method could not be read.</p>;
  // the statement that the marked instruction belongs to
  const marked = mark === null ? -1 : page.lines.findIndex((line) => line.offset >= mark);
  return (
    <>
      <p>
        Rebuilt from the bytecode to be easier to read. This is not the original source: local names
        are made up, loops appear as jumps and details can be wrong. Check the bytecode when it
        matters.
      </p>
      {!page.complete && <p className="warning">Warning: Parts of this method are shown as ?.</p>}
      <ScrollBox name="Java-like view of the method">
        <pre className={styles.java}>
          {page.lines.map(({ text }, index) => (
            <span
              key={index}
              className={index === marked ? styles.marked : undefined}
            >{`${/^(L\d+:|\/\/)/.test(text) ? '' : '  '}${displayText(text)}\n`}</span>
          ))}
        </pre>
      </ScrollBox>
      {page.isCut && <p>Only the start of the method is shown.</p>}
    </>
  );
}
