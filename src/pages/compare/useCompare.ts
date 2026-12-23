import { useCallback, useEffect, useRef, useState } from 'react';
import { isCompareMessage } from '../../scan/compare/checkMessages';
import type { CompareResult } from '../../scan/compare/protocol';
import type { Progress } from '../../scan/messages';
import { startWorker } from '../scanner/startWorker';
import type { ComparisonProps } from './view/Comparison';

export type FilePair = readonly [first: File, second: File];

const loadView = () => import('./view/Comparison');
type View = Awaited<ReturnType<typeof loadView>>;

export type CompareState =
  | { status: 'idle' }
  | { status: 'working'; files: FilePair; progress: Progress | null }
  | ({ status: 'done'; View: View['Comparison'] } & ComparisonProps)
  | { status: 'failed'; message: string }
  | { status: 'cancelled' };

const announceEveryMs = 5_000;
const viewNotLoaded =
  'The files were read, but the part of this page that shows the result could not be loaded. Check your connection, reload the page and choose the files again.';

export function useCompare() {
  const [state, setState] = useState<CompareState>({ status: 'idle' });
  const [announcement, setAnnouncement] = useState('');
  const stop = useRef<() => void>(undefined);

  useEffect(() => () => stop.current?.(), []);

  const start = useCallback((files: FilePair) => {
    stop.current?.();
    const loadedView = loadView().catch(() => null);
    let lastAnnounced = performance.now();

    function onFail(message: string) {
      stop.current = undefined;
      setState({ status: 'failed', message });
      setAnnouncement(`Error: ${message}`);
    }
    async function show(result: CompareResult) {
      const view = await loadedView;
      // cancelled or restarted
      if (stop.current !== run.stop) return;
      if (!view) {
        run.stop();
        return onFail(viewNotLoaded);
      }
      const answers = view.connectAnswers(run.worker);
      setState({ status: 'done', files, result, answers, View: view.Comparison });
      setAnnouncement(`Comparison finished. ${view.describeComparison(result).headline}`);
    }

    setState({ status: 'working', files, progress: null });
    setAnnouncement('Comparison started.');
    const run = startWorker(
      { type: 'compare', files: [...files] },
      {
        isMessage: isCompareMessage,
        onProgress(progress) {
          setState({ status: 'working', files, progress });
          if (performance.now() - lastAnnounced < announceEveryMs) return;
          lastAnnounced = performance.now();
          setAnnouncement(describeProgress(progress));
        },
        onDone(message) {
          if (message.type === 'compared') void show(message.result);
        },
        onFail,
      },
    );
    stop.current = run.stop;
  }, []);

  const reset = useCallback((status: 'idle' | 'cancelled') => {
    stop.current?.();
    stop.current = undefined;
    setState({ status });
    setAnnouncement(status === 'cancelled' ? 'Comparison cancelled.' : '');
  }, []);

  return { state, announcement, start, reset };
}

const steps = ['Reading the first file', 'Reading the second file', 'Comparing the entries'];

export function describeProgress({ step = 0, done, total }: Progress): string {
  const numbers = `${done.toLocaleString('en')} of ${total.toLocaleString('en')}`;
  return `${steps[step] ?? 'Working'}: ${numbers} entries.`;
}
