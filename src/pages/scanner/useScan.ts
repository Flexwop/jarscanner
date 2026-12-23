import { useCallback, useEffect, useRef, useState } from 'react';
import { isWorkerMessage, type Progress, type ScanResult } from '../../scan/messages';
import type { Contents } from './contents/contentsClient';
import { keepMany, keptMany } from './many/kept';
import type { Selection } from './many/selection';
import { formatNumber } from './numbers';
import { startWorker } from './startWorker';

const announceEveryMs = 5_000;

// most of the page's code, so only loaded with the first scan
const loadView = () => import('./Result');
type View = Awaited<ReturnType<typeof loadView>>;

const loadMany = () => import('./many');
type Many = Awaited<ReturnType<typeof loadMany>>;

export type ManyView = { status: 'many'; View: Many['ManyFiles'] } & NonNullable<
  Awaited<ReturnType<Many['openMany']>>
>;

export type ScanState =
  | { status: 'idle' }
  | { status: 'scanning'; file: File; progress: Progress | null }
  | {
      status: 'done';
      file: File;
      result: ScanResult;
      View: View['Result'];
      contents: Contents;
    }
  | { status: 'collecting' }
  | ManyView
  | { status: 'failed'; message: string }
  | { status: 'cancelled' };

const manyNotLoaded =
  'The part of this page that scans several files could not be loaded. Check your connection, reload the page and choose the files again.';
const noFiles = 'No .jar, .zip, .mrpack or .litemod file was found there.';
const viewNotLoaded =
  'The file was read, but the part of this page that shows the result could not be loaded. Check your connection, reload the page and scan the file again.';

interface Scan {
  state: ScanState;
  // for a polite live region
  announcement: string;
  start: (file: File) => void;
  startMany: (selection: Selection) => void;
  reset: (status: 'idle' | 'cancelled') => void;
}

/** The worker stays alive after the scan to answer questions about the file. */
export function useScan(): Scan {
  const [state, setState] = useState<ScanState>(() => keptMany() ?? { status: 'idle' });
  const [announcement, setAnnouncement] = useState('');
  const stop = useRef(keptMany()?.scan.stop);

  useEffect(() => () => stop.current?.(), []);

  const onFail = useCallback((message: string) => {
    stop.current = undefined;
    setState({ status: 'failed', message });
    setAnnouncement(`Error: ${message}`);
  }, []);

  const start = useCallback(
    (file: File) => {
      stop.current?.();
      keepMany(null);
      // caught here, or a failed import is an unhandled rejection if the scan ends without it
      const loadedView = loadView().catch(() => null);
      let lastAnnounced = performance.now();

      async function show(result: ScanResult) {
        const view = await loadedView;
        // cancelled or restarted
        if (stop.current !== run.stop) return;
        if (!view) {
          run.stop();
          return onFail(viewNotLoaded);
        }
        const contents = view.contentsOf(view.connectWorker(run.worker));
        setState({ status: 'done', file, result, View: view.Result, contents });
        setAnnouncement(view.finishedText(result));
      }

      setState({ status: 'scanning', file, progress: null });
      setAnnouncement('Analysis started.');
      const run = startWorker(
        { type: 'scan', file },
        {
          isMessage: isWorkerMessage,
          onProgress(progress) {
            setState({ status: 'scanning', file, progress });
            if (performance.now() - lastAnnounced < announceEveryMs) return;
            lastAnnounced = performance.now();
            const { done, total } = progress;
            setAnnouncement(`${formatNumber(done)} of ${formatNumber(total)} entries read.`);
          },
          onDone: ({ result }) => void show(result),
          onFail,
        },
      );
      stop.current = run.stop;
    },
    [onFail],
  );

  const startMany = useCallback(
    (selection: Selection) => {
      stop.current?.();
      keepMany(null);
      let isEnded = false;
      stop.current = () => {
        isEnded = true;
      };
      setState({ status: 'collecting' });
      setAnnouncement('');
      void (async () => {
        const many = await loadMany().catch(() => null);
        const opened = await many?.openMany(selection);
        if (isEnded) return;
        if (!many || !opened) return onFail(many ? noFiles : manyNotLoaded);
        const view: ManyView = { status: 'many', View: many.ManyFiles, ...opened };
        keepMany(view);
        stop.current = opened.scan.stop;
        many.announceMany(opened.scan, setAnnouncement);
        opened.scan.start();
        setState(view);
      })();
    },
    [onFail],
  );

  const reset = useCallback((status: 'idle' | 'cancelled') => {
    stop.current?.();
    stop.current = undefined;
    keepMany(null);
    setState({ status });
    setAnnouncement(status === 'cancelled' ? 'Analysis cancelled.' : '');
  }, []);

  return { state, announcement, start, startMany, reset };
}
