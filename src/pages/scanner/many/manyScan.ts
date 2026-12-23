import { isWorkerMessage, type ScanResult } from '../../../scan/messages';
import { startWorker } from '../startWorker';
import type { PickedFile } from './collect';
import { compareOverviews, overviewOf, type Overview } from './overview';

export type FileState =
  | { status: 'waiting' }
  | { status: 'reading'; part: number }
  | { status: 'failed'; message: string }
  // null: no room to keep it, scan again to open
  | { status: 'done'; overview: Overview; result: ScanResult | null };

export interface ListedFile extends PickedFile {
  id: number;
  state: FileState;
}

export interface Snapshot {
  files: readonly ListedFile[];
  isRunning: boolean;
}

export interface ManyLimits {
  workers: number;
  // larger files are scanned alone
  bytesAtOnce: number;
  // as JSON, all kept results together
  keptLength: number;
}

const MiB = 1024 * 1024;

/** leave one core for the page */
export const defaultManyLimits = (cores = navigator.hardwareConcurrency || 2): ManyLimits => ({
  ...{ workers: Math.min(3, Math.max(1, cores - 1)), bytesAtOnce: 48 * MiB, keptLength: 64 * MiB },
});

/** One worker per file, so a hang or crash doesn't affect the others. */
export class ManyScan {
  readonly #limits: ManyLimits;
  readonly #files = new Map<number, ListedFile>();
  readonly #running = new Map<number, { stop: () => void; size: number }>();
  readonly #listeners = new Set<() => void>();
  #keptLength = 0;
  #isRunning = false;
  #snapshot: Snapshot;

  constructor(files: readonly PickedFile[], limits = defaultManyLimits()) {
    this.#limits = limits;
    for (const [id, picked] of files.entries()) {
      this.#files.set(id, { ...picked, id, state: { status: 'waiting' } });
    }
    this.#snapshot = this.#takeSnapshot();
  }

  readonly snapshot = (): Snapshot => this.#snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  // also resumes after `stop`
  readonly start = (): void => {
    this.#isRunning = true;
    this.#fill();
    this.#changed();
  };

  readonly stop = (): void => {
    for (const [id, { stop }] of this.#running) {
      stop();
      this.#set(id, { status: 'waiting' });
    }
    this.#running.clear();
    this.#isRunning = false;
    this.#changed();
  };

  #fill(): void {
    for (const { id, file, state } of this.#files.values()) {
      if (state.status !== 'waiting') continue;
      let size = file.size;
      for (const running of this.#running.values()) size += running.size;
      const hasRoom =
        this.#running.size === 0 ||
        (this.#running.size < this.#limits.workers && size <= this.#limits.bytesAtOnce);
      if (!hasRoom) return;
      this.#scan(id, file);
    }
    this.#isRunning = this.#running.size > 0;
  }

  #scan(id: number, file: File): void {
    this.#set(id, { status: 'reading', part: 0 });
    const end = (state: FileState) => {
      this.#running.delete(id);
      this.#set(id, state);
      this.#fill();
      this.#changed();
    };
    const { stop } = startWorker(
      { type: 'scan', file },
      {
        isMessage: isWorkerMessage,
        onProgress: ({ done, total }) => {
          this.#set(id, { status: 'reading', part: total > 0 ? done / total : 0 });
          this.#changed();
        },
        onDone: ({ result }) => {
          stop();
          end({ status: 'done', overview: overviewOf(result), result: this.#keep(result) });
        },
        onFail: (message) => end({ status: 'failed', message }),
      },
    );
    this.#running.set(id, { stop, size: file.size });
  }

  #keep(result: ScanResult): ScanResult | null {
    const length = JSON.stringify(result).length;
    if (this.#keptLength + length > this.#limits.keptLength) return null;
    this.#keptLength += length;
    return result;
  }

  #set(id: number, state: FileState): void {
    const listed = this.#files.get(id);
    if (listed) this.#files.set(id, { ...listed, state });
  }

  #changed(): void {
    this.#snapshot = this.#takeSnapshot();
    for (const listener of this.#listeners) listener();
  }

  #takeSnapshot(): Snapshot {
    return { files: [...this.#files.values()].sort(compareFiles), isRunning: this.#isRunning };
  }
}

const statusOrder: readonly FileState['status'][] = ['done', 'failed', 'reading', 'waiting'];
const unread = { worst: 'unread', counts: { high: 0, medium: 0, low: 0, info: 0 } } as const;

function compareFiles(a: ListedFile, b: ListedFile): number {
  const [first, second] = [asOverview(a), asOverview(b)];
  if (first && second) return compareOverviews(first, second) || a.id - b.id;
  return statusOrder.indexOf(a.state.status) - statusOrder.indexOf(b.state.status) || a.id - b.id;
}

const asOverview = ({ state }: ListedFile): Overview | null =>
  state.status === 'done'
    ? state.overview
    : state.status === 'failed'
      ? { ...unread, types: '', name: '', sha256: null, isIncomplete: true }
      : null;
