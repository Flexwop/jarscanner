import { count, formatNumber } from '../numbers';
import type { Picked } from './collect';
import type { ListedFile, Snapshot } from './manyScan';
import type { Worst } from './overview';

export const worstOf = ({ state }: ListedFile): Worst | null =>
  state.status === 'done' ? state.overview.worst : state.status === 'failed' ? 'unread' : null;

export function countWorst(files: readonly ListedFile[]): Record<Worst, number> {
  const counts = { high: 0, medium: 0, unread: 0, low: 0, info: 0, none: 0 };
  for (const file of files) {
    const worst = worstOf(file);
    if (worst) counts[worst] += 1;
  }
  return counts;
}

const finished = (files: readonly ListedFile[]) =>
  files.filter((file) => worstOf(file) !== null).length;

export function describeMany({ files, isRunning }: Snapshot): string {
  const done = finished(files);
  if (isRunning || done < files.length) {
    return `${formatNumber(done)} of ${count(files.length, 'file')} read.`;
  }
  const { high, medium, unread } = countWorst(files);
  const rest = unread > 0 ? ` ${count(unread, 'file')} could not be checked.` : '';
  if (high + medium > 0) {
    return `Indicators that can point to harmful code were found in ${count(high + medium, 'file')}. Open ${high + medium === 1 ? 'it' : 'them'} and read the findings.${rest}`;
  }
  return `No file has a High or Medium finding.${rest}`;
}

export function describeLeftOut({ others, unreadable, isCut, files }: Picked): string | null {
  const parts = [
    others > 0 &&
      `${count(others, 'other file')} in the folder ${others === 1 ? 'is' : 'are'} not in the list, because only names ending in .jar, .zip, .mrpack or .litemod are scanned.`,
    unreadable > 0 &&
      `${count(unreadable, 'file or folder', 'files or folders')} could not be opened.`,
    isCut &&
      `There are more files than are scanned at once. These are the first ${formatNumber(files.length)}.`,
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(' ') : null;
}
