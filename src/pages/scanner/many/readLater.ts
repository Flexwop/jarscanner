import { isWorkerMessage, type ScanResult } from '../../../scan/messages';
import { connectWorker, contentsOf, type Ask, type Contents } from '../contents/contentsClient';
import { startWorker } from '../startWorker';

interface Reading {
  result: ScanResult;
  ask: Ask;
}

export interface LaterFile {
  contents: Contents;
  result: () => Promise<ScanResult | null>;
  stop: () => void;
}

export function readLater(file: File): LaterFile {
  let reading: Promise<Reading | null> | null = null;
  let stop = () => {};
  const read = () =>
    (reading ??= new Promise((resolve) => {
      const run = startWorker(
        { type: 'scan', file },
        {
          isMessage: isWorkerMessage,
          onProgress: () => {},
          onDone: ({ result }) => resolve({ result, ask: connectWorker(run.worker) }),
          onFail: () => resolve(null),
        },
      );
      stop = () => {
        run.stop();
        resolve(null);
      };
    }));
  return {
    contents: contentsOf(async (question) => (await read())?.ask(question) ?? null),
    result: async () => (await read())?.result ?? null,
    stop: () => {
      stop();
      reading = null;
    },
  };
}
