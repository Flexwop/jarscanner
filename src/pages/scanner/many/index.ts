import { count } from '../numbers';
import { collectFiles, type Picked } from './collect';
import { describeMany, worstOf } from './describeMany';
import { ManyScan } from './manyScan';
import type { Selection } from './selection';

export { ManyFiles } from './ManyFiles';

const announceEveryMs = 5_000;

export async function openMany(
  selection: Selection,
): Promise<{ picked: Picked; scan: ManyScan } | null> {
  const picked = await collectFiles(selection);
  return picked.files.length > 0 ? { picked, scan: new ManyScan(picked.files) } : null;
}

export function announceMany(scan: ManyScan, announce: (text: string) => void): void {
  let last = performance.now();
  let wasRunning = false;
  scan.subscribe(() => {
    const snapshot = scan.snapshot();
    const { files, isRunning } = snapshot;
    const isFinished = files.every((file) => worstOf(file) !== null);
    if (isRunning !== wasRunning) {
      if (isRunning) announce(`Scan of ${count(files.length, 'file')} started.`);
      else announce(isFinished ? `Scan finished. ${describeMany(snapshot)}` : 'Scan cancelled.');
      wasRunning = isRunning;
      last = performance.now();
    } else if (isRunning && performance.now() - last >= announceEveryMs) {
      last = performance.now();
      announce(describeMany(snapshot));
    }
  });
}
