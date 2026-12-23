import type { Progress, WorkerMessage, WorkerRequest } from '../../scan/messages';
import { displayText } from './displayText';

// progress comes about ten times a second, so this means it hangs
const silenceMs = 15_000;

const failures = {
  'unreadable-file':
    'The browser could not read this file. It may have been moved or changed, or it is a folder.',
  internal: 'The scan failed because of a bug in this page. The file was not read completely.',
};

interface Handlers<Message extends WorkerMessage> {
  isMessage: (value: unknown) => value is Message;
  onProgress: (progress: Progress) => void;
  onDone: (message: Exclude<Message, { type: 'progress' | 'failed' }>) => void;
  onFail: (message: string) => void;
}

/** New worker per request. No callback runs after stop. */
export function startWorker<Message extends WorkerMessage>(
  request: WorkerRequest,
  { isMessage, onProgress, onDone, onFail }: Handlers<Message>,
): { worker: Worker; stop: () => void } {
  const worker = new Worker(new URL('../../scan/scan.worker.ts', import.meta.url), {
    type: 'module',
  });
  let silence: ReturnType<typeof setTimeout>;
  let lastEntry = '';

  const stop = () => {
    clearTimeout(silence);
    worker.terminate();
  };
  function fail(message: string) {
    stop();
    onFail(message);
  }
  function expectMessage() {
    clearTimeout(silence);
    silence = setTimeout(() => {
      const where = lastEntry ? ` while reading ${displayText(lastEntry)}` : '';
      fail(`The scan stopped responding${where} and was cancelled.`);
    }, silenceMs);
  }

  worker.onerror = () => fail(failures.internal);
  worker.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (!isMessage(data)) return fail(failures.internal);
    // narrowing doesn't work on the type parameter
    const message: WorkerMessage = data;
    if (message.type === 'failed') return fail(failures[message.reason]);
    if (message.type === 'progress') {
      expectMessage();
      lastEntry = message.entry;
      return onProgress(message);
    }
    clearTimeout(silence);
    onDone(data as Exclude<Message, { type: 'progress' | 'failed' }>);
  };
  expectMessage();
  worker.postMessage(request);
  return { worker, stop };
}
