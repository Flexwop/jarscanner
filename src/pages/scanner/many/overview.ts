import { severities, type Severity } from '../../../scan/findings';
import type { ScanResult } from '../../../scan/messages';
import { groupFindings } from '../entries';
import { distinct } from '../Facts';
import { formatNames } from '../formatNames';
import { problemTexts } from '../problemTexts';

/** none: no rule matched, unread: rules didn't run */
export type Worst = Severity | 'none' | 'unread';

/** ordinary files have Low and Info too, so unread ones go before them */
export const worstOrder: readonly Worst[] = ['high', 'medium', 'unread', 'low', 'info', 'none'];

export interface Overview {
  worst: Worst;
  counts: Record<Severity, number>;
  types: string;
  name: string;
  sha256: string | null;
  isIncomplete: boolean;
}

export function overviewOf({ findings, descriptors, hashes, problems }: ScanResult): Overview {
  const entries = groupFindings(findings ?? []);
  const countOf = (severity: Severity) =>
    entries.filter(({ main }) => main.severity === severity).length;
  const mods = descriptors.flatMap((descriptor) => descriptor.mods);
  return {
    worst: findings ? (findings[0]?.severity ?? 'none') : 'unread',
    counts: {
      ...{ high: countOf('high'), medium: countOf('medium') },
      ...{ low: countOf('low'), info: countOf('info') },
    },
    types: distinct(descriptors.map(({ format }) => formatNames[format])),
    name: [
      distinct(mods.map((mod) => mod.name ?? mod.id)),
      distinct(mods.map((mod) => mod.version)),
    ]
      .filter(Boolean)
      .join(' '),
    sha256: hashes?.sha256 ?? null,
    isIncomplete: problems.some(({ kind }) => problemTexts[kind].level === 'error'),
  };
}

export function compareOverviews(a: Overview, b: Overview): number {
  const byWorst = worstOrder.indexOf(a.worst) - worstOrder.indexOf(b.worst);
  if (byWorst !== 0) return byWorst;
  for (const severity of severities) {
    const difference = b.counts[severity] - a.counts[severity];
    if (difference !== 0) return difference;
  }
  return 0;
}
