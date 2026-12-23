import { useEffect, useRef } from 'react';
import { displayText } from '../displayText';
import { formatNumber } from '../numbers';
import type { Contents } from './contentsClient';
import { ScrollBox, scrollInBox } from './ScrollBox';
import { useReply } from './useReply';
import { ViewFrame } from './ViewFrame';
import styles from './Contents.module.css';

interface TextViewProps {
  contents: Contents;
  target: { entry: number } | { path: string };
  found?: string;
  heading: 'h4' | 'h5';
  onClose: () => void;
}

export function TextView({ contents, target, found = '', heading, onClose }: TextViewProps) {
  const file = useReply(contents, { type: 'text', ...target });
  const mark = useRef<HTMLElement>(null);
  const isReady = file !== undefined;
  useEffect(() => {
    if (isReady && mark.current) scrollInBox(mark.current);
  }, [isReady]);

  // long texts were cut at both ends
  const wanted = found.replace(/^…|…$/g, '');
  const at = wanted === '' ? -1 : (file?.text.indexOf(wanted) ?? -1);
  return (
    <ViewFrame
      title={(file ? displayText(file.path) : 'Text') + (contents.label ?? '')}
      what="text"
      {...{ heading, isReady, onClose }}
    >
      {file === undefined && <p>Reading the text.</p>}
      {file === null && <p className="error">Error: This text could not be read.</p>}
      {file && file.text.length < file.total && (
        <p className="hint">
          The first {formatNumber(file.text.length)} of {formatNumber(file.total)} characters.
        </p>
      )}
      {file && (
        <ScrollBox name={`Text of ${displayText(file.path)}${contents.label ?? ''}`}>
          <pre className={styles.file}>
            {at < 0 ? (
              displayLines(file.text)
            ) : (
              <>
                {displayLines(file.text.slice(0, at))}
                <mark ref={mark}>{displayLines(file.text.slice(at, at + wanted.length))}</mark>
                {displayLines(file.text.slice(at + wanted.length))}
              </>
            )}
          </pre>
        </ScrollBox>
      )}
    </ViewFrame>
  );
}

const displayLines = (text: string) =>
  text
    .split(/(\r\n|[\n\r\t])/)
    .map((part, index) => (index % 2 === 0 ? displayText(part) : part === '\t' ? part : '\n'))
    .join('');
