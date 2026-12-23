import type { CompareResult } from '../../../scan/compare/protocol';
import type { Finding } from '../../../scan/findings';
import type { Contents } from '../../scanner/contents/contentsClient';
import { groupFindings } from '../../scanner/entries';
import { FindingRows } from '../../scanner/FindingRows';
import type { Answers } from './answers';
import { noteOn, type FindingGroups } from './groupChanges';
import own from './Comparison.module.css';

interface ComparedFindingsProps {
  groups: FindingGroups;
  result: CompareResult;
  answers: Answers;
}

export function ComparedFindings({ groups, result, answers }: ComparedFindingsProps) {
  const { difference, isSame } = result;
  const { added, elsewhere, removed, same } = groups;
  const { first, second } = answers;
  const changes = new Map(difference?.findings.map((change) => [change.id, change]));
  const noteFor = (finding: Finding) => noteOn(finding, changes.get(finding.id));
  const rows = (findings: readonly Finding[], contents: Contents) => (
    <FindingRows entries={groupFindings(findings)} {...{ contents, noteFor }} />
  );
  if (isSame) {
    return same.length === 0 ? (
      <p>No rule matched. This does not show that the files are fine.</p>
    ) : (
      <>
        <h3>In both files</h3>
        {rows(same, second)}
      </>
    );
  }
  return (
    <>
      <h3>Only in the second file</h3>
      {added.length > 0 ? (
        rows(added, second)
      ) : (
        <p>
          None. That does not show that the changes are fine: the rules only know patterns that were
          seen before. The tabs Classes, Files and Texts have everything that is different.
        </p>
      )}
      {elsewhere.length > 0 && (
        <>
          <h3>In both files, but at new places</h3>
          <p className="hint">Only the places that the first file does not have are listed.</p>
          {rows(elsewhere, second)}
        </>
      )}
      {removed.length > 0 && (
        <>
          <h3>Only in the first file</h3>
          {rows(removed, first)}
        </>
      )}
      {same.length > 0 && (
        <details className={own.same}>
          <summary>In both files, without a new place ({same.length})</summary>
          {rows(same, second)}
        </details>
      )}
    </>
  );
}
