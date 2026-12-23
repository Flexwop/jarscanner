import { useEffect, useState } from 'react';
import type { ScanResult } from '../../../scan/messages';
import { displayText } from '../displayText';
import { Result } from '../Result';
import { readLater } from './readLater';

interface OpenedFileProps {
  file: File;
  // null: result wasn't kept, scan again
  result: ScanResult | null;
}

export function OpenedFile({ file, result: kept }: OpenedFileProps) {
  const [later] = useState(() => readLater(file));
  const [read, setRead] = useState<ScanResult | null>();
  const result = kept ?? read;

  useEffect(() => {
    let isCurrent = true;
    if (!kept) {
      void later.result().then((next) => {
        if (isCurrent) setRead(next);
      });
    }
    return () => {
      isCurrent = false;
      later.stop();
    };
  }, [later, kept]);

  if (result) return <Result file={file} result={result} contents={later.contents} />;
  return (
    <p role="status">
      {result === null
        ? 'Error: The file could not be read again. It may have been moved or changed.'
        : `The result of this file was not kept, so ${displayText(file.name)} is read again.`}
    </p>
  );
}
