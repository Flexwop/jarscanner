import { useEffect, useRef, useState } from 'react';
import type { CallTarget, ClassItem, CodePage } from '../../../scan/contents/protocol';
import { displayText } from '../displayText';
import { methodName } from '../methodName';
import { formatNumber } from '../numbers';
import type { Contents } from './contentsClient';
import { JavaCode } from './JavaCode';
import { Pager } from './Pager';
import { ScrollBox, scrollInBox } from './ScrollBox';
import { methodSignature } from './signature';
import { useReply } from './useReply';
import styles from './Contents.module.css';

export interface Mark {
  offset: number;
  note: string;
}

export interface CallSite {
  entry: number;
  method: number;
  offset: number;
  name: string;
}

interface MethodCodeProps {
  contents: Contents;
  item: ClassItem;
  method: number;
  mark: Mark | null;
  onFollow: (call: CallTarget, site: CallSite) => void;
  onBack: () => void;
}

const instructions = { one: 'instruction', many: 'instructions' };

export function MethodCode(props: MethodCodeProps) {
  const { contents, item, method, mark, onFollow, onBack } = props;
  const { entry, name: className } = item;
  const [from, setFrom] = useState<number | null>(null);
  const [isJava, setJava] = useState(false);
  const start = from !== null ? { from } : mark ? { offset: mark.offset } : { from: 0 };
  const page = useReply(contents, { type: 'code', entry, method, ...start });
  const name = useRef<HTMLParagraphElement>(null);
  const markedRow = useRef<HTMLTableRowElement>(null);
  const isReady = Boolean(page);
  useEffect(() => {
    if (!isReady) return;
    const target = markedRow.current ?? name.current;
    target?.focus({ preventScroll: true });
    if (markedRow.current) scrollInBox(markedRow.current);
    else target?.scrollIntoView({ block: 'nearest' });
  }, [isReady]);

  if (page === undefined) return <p>Reading the method.</p>;
  if (page === null) return <p className="error">Error: This method could not be read.</p>;
  return (
    <>
      <p ref={name} tabIndex={-1} className={styles.method}>
        <code>{displayText(methodSignature(page.method))}</code>
      </p>
      <p>
        <button type="button" className={styles.textButton} onClick={onBack}>
          All methods and fields of this class
        </button>{' '}
        {page.total > 0 && (
          <button type="button" className={styles.textButton} onClick={() => setJava(!isJava)}>
            {isJava ? 'Show the bytecode' : 'Show as Java (simplified)'}
          </button>
        )}
      </p>
      {page.total === 0 ? (
        <p>This method has no instructions in the class file.</p>
      ) : isJava ? (
        <JavaCode {...{ contents, entry, method }} mark={mark?.offset ?? null} />
      ) : (
        <>
          <Pager page={page} what={instructions} onPage={setFrom} />
          <ScrollBox
            name={`Instructions of ${displayText(methodName(page.method.name + page.method.descriptor))}${contents.label ?? ''}`}
          >
            <table className={styles.listing}>
              <thead>
                <tr>
                  <th scope="col">Offset</th>
                  <th scope="col">Instruction</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map(({ offset, instruction, operands, target }) => {
                  const isMarked = offset === mark?.offset;
                  return (
                    <tr
                      key={offset}
                      ref={isMarked ? markedRow : undefined}
                      tabIndex={isMarked ? -1 : undefined}
                      className={isMarked ? styles.marked : undefined}
                    >
                      <td>{offset}</td>
                      <td>
                        <code>
                          <span className={styles.instruction}>{instruction}</span>{' '}
                          {target ? (
                            <button
                              type="button"
                              className={styles.textButton}
                              onClick={() =>
                                onFollow(target, { entry, method, offset, name: className })
                              }
                            >
                              {displayText(operands)}
                            </button>
                          ) : (
                            displayText(operands)
                          )}
                        </code>
                        {isMarked && <span className={styles.note}>{mark.note}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollBox>
          {page.items.length > 30 && page.items.length < page.total && (
            <Pager
              page={page}
              what={instructions}
              isRepeated
              onPage={(next) => {
                setFrom(next);
                name.current?.focus({ preventScroll: true });
                name.current?.scrollIntoView();
              }}
            />
          )}
        </>
      )}
      <CodeNotes page={page} />
    </>
  );
}

function CodeNotes({ page: { damagedAt, handlers, moreHandlers } }: { page: CodePage }) {
  return (
    <>
      {damagedAt !== null && (
        <p className="warning">
          Warning: From offset {formatNumber(damagedAt)} on, the bytes are not instructions.
        </p>
      )}
      {handlers.length > 0 && (
        <>
          <p>Exceptions that are caught, by offset:</p>
          <ul className={styles.list}>
            {handlers.map((handler, index) => (
              <li key={index}>{displayText(handler)}</li>
            ))}
            {moreHandlers > 0 && <li>and {formatNumber(moreHandlers)} more</li>}
          </ul>
        </>
      )}
    </>
  );
}
