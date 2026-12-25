import { displayText } from '../displayText';
import type { JavaLine } from '../../../scan/contents/protocol';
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
  const marked = mark === null ? -1 : markedLine(page.lines, mark);
  const hasJumps = page.lines.some(({ text }) => /\bgoto L\d+;$/.test(text));
  return (
    <>
      <p>
        Rebuilt from the bytecode to be easier to read. This is not the original source: the names
        of variables are made up and details can be wrong. Check the bytecode when it matters.
        {hasJumps &&
          ' Where no if or loop fits, a goto shows where the code goes on. Java itself has no goto.'}
      </p>
      {!page.complete && (
        <p className="warning">
          Warning: Parts of this method could not be followed. A ? stands for what is missing.
        </p>
      )}
      <ScrollBox name="Java-like view of the method">
        <pre className={styles.java}>
          {page.lines.map(({ text, depth }, index) => (
            <span
              key={index}
              className={index === marked ? styles.marked : undefined}
            >{`${'  '.repeat(
              /^L\d+:$/.test(text) ? depth : depth + 1,
            )}${displayText(text)}\n`}</span>
          ))}
        </pre>
      </ScrollBox>
      {page.isCut && <p>Only the start of the method is shown.</p>}
    </>
  );
}

// The statement that the instruction belongs to. The condition of a loop can be in front of its
// body and behind it in the bytecode, so take the nearest one.
function markedLine(lines: readonly JavaLine[], mark: number): number {
  let nearest = -1;
  lines.forEach(({ offset }, index) => {
    if (offset >= mark && offset < (lines[nearest]?.offset ?? Infinity)) nearest = index;
  });
  return nearest;
}
