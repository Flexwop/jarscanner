import type { Finding } from '../../scan/findings';
import type { Contents } from './contents/contentsClient';
import type { Entry } from './entries';
import { FindingRows } from './FindingRows';
import { formatNumber } from './numbers';

interface FindingsProps {
  // null if the code wasn't checked
  findings: readonly Finding[] | null;
  entries: readonly Entry[];
  contents: Contents;
}

export function Findings({ findings, entries, contents }: FindingsProps) {
  if (!findings) return <p>No rule was run, because the file could not be read.</p>;
  const rules = (
    <a href="/rules/" target="_blank" rel="noopener">
      the rules page
    </a>
  );
  if (findings.length === 0) {
    return (
      <p>
        No rule matched. This does not show that the file is fine: the rules, listed on {rules}{' '}
        (opens in a new tab), only know patterns that were seen before.
      </p>
    );
  }
  return (
    <>
      <p className="hint">
        Open a row for the reason and the place in the file. Each one says what the code can do, not
        what it was written for. High and Medium are rare in ordinary files, Low and Info are
        common. What every rule looks for is on {rules} (opens in a new tab).
        {findings.length > entries.length &&
          ` ${formatNumber(findings.length)} rules matched. Those that are about the same code are listed and counted as one finding.`}
      </p>
      <FindingRows entries={entries} contents={contents} />
    </>
  );
}
