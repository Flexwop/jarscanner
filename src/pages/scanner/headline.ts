import type { Finding } from '../../scan/findings';
import type { ScanResult } from '../../scan/messages';
import { groupFindings } from './entries';
import { count } from './numbers';
import { problemTexts } from './problemTexts';

export const limitsNote =
  'This is a static check against a list of known patterns. It does not show that the file is fine: obfuscated, encrypted or downloaded code can hide anything from it.';

export function describeResult({ findings, problems }: ScanResult): {
  headline: string;
  note: string;
} {
  if (!findings) {
    return {
      headline: 'The file could not be read. The code was not checked.',
      note: 'No rule was run, so this result says nothing about what the file does.',
    };
  }
  const incomplete = problems.some(({ kind }) => problemTexts[kind].level === 'error');
  const notes = [limitsNote];
  if (findings.some(({ id }) => unreadable.has(id))) {
    notes.unshift(
      'This file has native code or packed data. The scanner cannot read inside it, so what that part does is unknown.',
    );
  }
  if (incomplete) notes.unshift('Part of the file was not read. The list of problems says which.');
  return { headline: findingsHeadline(findings, incomplete), note: notes.join(' ') };
}

// methods, programs and data that are not Java
const unreadable = new Set(['NATIVE-002', 'NATIVE-003', 'NATIVE-004', 'NATIVE-005', 'CHAIN-007']);

function findingsHeadline(findings: Finding[], incomplete: boolean): string {
  if (findings.some(({ severity }) => severity === 'high' || severity === 'medium')) {
    return 'Indicators were found that can point to harmful code. Read the findings.';
  }
  if (findings.length > 0) {
    return 'Some indicators were found. They are common in ordinary files too.';
  }
  return incomplete
    ? 'No indicators from this list were found in the part that was read.'
    : 'No indicators from this list were found.';
}

export function finishedText({ classes, findings, problems }: ScanResult): string {
  const found = problems.length > 0 ? `, ${count(problems.length, 'problem')}` : '';
  const checked = findings
    ? count(groupFindings(findings).length, 'finding')
    : 'the code was not checked';
  return `Analysis finished: ${checked}, ${count(classes, 'class', 'classes')}${found}.`;
}
