import { act } from '@testing-library/react';
import type { ScanResult, WorkerRequest } from '../scan/messages';

/** jsdom has no Worker. The test sends the messages. */
export class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  requests: WorkerRequest[] = [];
  terminated = false;

  constructor() {
    FakeWorker.all.push(this);
  }
  static get running(): FakeWorker[] {
    return FakeWorker.all.filter(({ terminated }) => !terminated);
  }
  static scanning(name: string): FakeWorker {
    const worker = FakeWorker.running.find(({ file }) => file === name);
    if (!worker) throw new Error(`nothing scans ${name}`);
    return worker;
  }
  get file(): string | undefined {
    const [first] = this.requests;
    return first?.type === 'scan' ? first.file.name : undefined;
  }
  postMessage(request: WorkerRequest) {
    this.requests.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  send(data: unknown) {
    act(() => this.onmessage?.({ data }));
  }
}

export const emptyResult: ScanResult = {
  hashes: { sha256: 'a'.repeat(64), sha1: 'b'.repeat(40), md5: 'c'.repeat(32) },
  findings: [],
  descriptors: [],
  entries: 12,
  nestedArchives: 0,
  nestedEntries: 0,
  declaredArchives: 0,
  classes: 3,
  previewClasses: 0,
  versions: { oldest: { major: 52, minor: 0 }, newest: { major: 65, minor: 0 } },
  problems: [],
};
