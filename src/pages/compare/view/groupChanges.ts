import type { CompareResult, FindingChange } from '../../../scan/compare/protocol';
import { isWorse, type Finding } from '../../../scan/findings';
import { formatNumber } from '../../scanner/numbers';
import { severityNames } from '../../scanner/severityNames';

export interface FindingGroups {
  added: Finding[];
  elsewhere: Finding[];
  removed: Finding[];
  same: Finding[];
}

/** null if one of the files wasn't checked */
export function groupChanges({ results, difference }: CompareResult): FindingGroups | null {
  const [before, after] = results;
  if (!before.findings || !after.findings) return null;
  const groups: FindingGroups = { added: [], elsewhere: [], removed: [], same: [] };
  const changes = new Map(difference?.findings.map((change) => [change.id, change]));
  for (const finding of after.findings) {
    const change = changes.get(finding.id);
    if (!change) groups.same.push(finding);
    else if (change.was === null || isWorse(finding.severity, change.was)) {
      groups.added.push(finding);
    } else if (change.newPlaces > 0) {
      const { places: evidence, newPlaces: count } = change;
      groups.elsewhere.push({ ...finding, evidence, count });
    } else groups.same.push(finding);
  }
  const known = new Set(after.findings.map(({ id }) => id));
  groups.removed = before.findings.filter(({ id }) => !known.has(id));
  return groups;
}

export function noteOn({ severity }: Finding, change: FindingChange | undefined): string | null {
  if (!change?.was) return null;
  const { was, newPlaces, isComplete } = change;
  const notes: string[] = [];
  if (isWorse(severity, was)) {
    notes.push(
      `In the first file this rule matched too, but counted as ${severityNames[was]}. ` +
        (newPlaces === 0
          ? 'The places are the same; what leads to them or stands next to them has changed.'
          : `The first file does not have ${formatNumber(newPlaces)} of the places.`),
    );
  }
  if (newPlaces > 0 && !isComplete) {
    notes.push(
      'There were more places than are kept, so the first file may have some of these too.',
    );
  }
  return notes.join(' ') || null;
}
