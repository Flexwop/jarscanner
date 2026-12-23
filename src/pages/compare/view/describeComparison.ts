import type { ChangedClass, CompareResult, Difference } from '../../../scan/compare/protocol';
import { groupFindings } from '../../scanner/entries';
import { count } from '../../scanner/numbers';
import { problemTexts } from '../../scanner/problemTexts';
import { groupChanges } from './groupChanges';

const limits =
  'This is a comparison of two files and a static check against a list of known patterns. It does not show that the second file is fine.';

export function describeComparison(result: CompareResult): { headline: string; note: string } {
  const { results, isSame, difference } = result;
  if (isSame) {
    return {
      headline: 'The two files are the same, byte for byte.',
      note: 'Whatever the first file does, the second does too. That says nothing about what it does: read the findings.',
    };
  }
  const groups = groupChanges(result);
  if (!groups || !difference) {
    const [first, second] = results.map(({ findings }) => findings !== null);
    const unread = first
      ? 'The second file could not be read.'
      : second
        ? 'The first file could not be read.'
        : 'Neither file could be read.';
    return {
      headline: `${unread} The files were not compared.`,
      note: 'They are not the same file. Nothing can be said about what is different.',
    };
  }
  const isPartly =
    difference.classes.unclear + difference.files.unclear > 0 ||
    results.some(({ problems }) =>
      problems.some(({ kind }) => problemTexts[kind].level === 'error'),
    );
  return {
    headline: headlineFor(groupFindings(groups.added).length, groups.elsewhere.length, difference),
    note: isPartly ? `Part of the files could not be read or compared. ${limits}` : limits,
  };
}

function headlineFor(added: number, elsewhere: number, difference: Difference): string {
  if (added > 0) {
    return `The second file has ${count(added, 'finding')} that the first does not have.`;
  }
  if (elsewhere > 0) {
    return `No rule matches only the second file, but ${count(elsewhere, 'rule matches', 'rules match')} at new places.`;
  }
  return countChanges(difference) > 0
    ? 'The files are different, but no rule matches at a new place.'
    : 'The files are different, but every entry has the same content.';
}

function countChanges({ classes, files }: Difference): number {
  return [...Object.values(classes), ...Object.values(files)].reduce((sum, n) => sum + n, 0);
}

export function describeChanges(difference: Difference): string[] {
  const { classes, files, same, initialisers, addresses, texts } = difference;
  const sentences = [
    `${changesOf(count(classes.changed, 'class', 'classes'), classes)} ${count(same.classes, 'class is', 'classes are')} the same.`,
  ];
  if (initialisers > 0) {
    sentences.push(
      `${count(initialisers, 'changed class has', 'changed classes have')} a new or different static initialiser. It runs as soon as the class is used, so added code is often started there.`,
    );
  }
  if (classes.rebuilt > 0) {
    sentences.push(
      `${count(classes.rebuilt, 'class has', 'classes have')} other bytes but the same instructions and declarations, as after building the same source again.`,
    );
  }
  sentences.push(
    `${changesOf(count(files.changed, 'other file'), files)} ${count(same.files, 'is', 'are')} the same.`,
  );
  const unclear = classes.unclear + files.unclear;
  if (unclear > 0) {
    sentences.push(
      `${count(unclear, 'entry', 'entries')} could not be compared, because ${unclear === 1 ? 'it' : 'they'} could not be read or taken apart.`,
    );
  }
  if (addresses.total > 0) {
    sentences.push(`${count(addresses.total, 'address is', 'addresses are')} new.`);
  }
  if (texts > 0)
    sentences.push(`${count(texts, 'text in the code is', 'texts in the code are')} new.`);
  return sentences;
}

function changesOf(
  changed: string,
  counts: Pick<Difference['files'], 'added' | 'removed' | 'moved'>,
) {
  const moved = counts.moved > 0 ? `, ${counts.moved} only renamed` : '';
  return `${changed} changed, ${counts.added} new, ${counts.removed} gone${moved}.`;
}

const partTexts: Record<ChangedClass['parts'][number], string> = {
  version: 'version of Java it was compiled for',
  nesting: 'which classes are inside which',
  kind: 'modifiers of the class',
  parent: 'parent class',
  interfaces: 'interfaces',
  annotations: 'annotations',
  attributes: 'other attributes',
};

export const describeParts = (parts: ChangedClass['parts']) =>
  parts.map((part) => partTexts[part]).join(', ');
