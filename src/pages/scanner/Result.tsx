import type { ScanResult } from '../../scan/messages';
import { ContentsLists } from './contents/ContentsLists';
import type { Contents } from './contents/contentsClient';
import { Details } from './Details';
import { groupFindings } from './entries';
import { Findings } from './Findings';
import { count } from './numbers';
import { LookUp } from './lookup/LookUp';
import { ResultHead } from './ResultHead';
import { Summary } from './summary/Summary';
import { Tabs, type Tab } from './Tabs';

export { connectWorker, contentsOf } from './contents/contentsClient';
export { finishedText } from './headline';

interface ResultProps {
  file: File;
  result: ScanResult;
  contents: Contents;
  onAnother?: (() => void) | undefined;
}

export function Result({ file, result, contents, onAnother }: ResultProps) {
  const entries = groupFindings(result.findings ?? []);
  const { problems } = result;
  const tabs: Tab[] = [
    {
      name: 'Findings',
      note: result.findings ? `(${entries.length})` : '(not run)',
      panel: <Findings findings={result.findings} entries={entries} contents={contents} />,
    },
    {
      name: 'Details',
      ...(problems.length > 0 && { note: `(${count(problems.length, 'problem')})` }),
      panel: <Details file={file} result={result} />,
    },
  ];
  if (result.entries > 0) {
    tabs.push({ name: 'Contents', panel: <ContentsLists contents={contents} /> });
  }
  if (result.hashes) {
    const { sha256 } = result.hashes;
    const { descriptors } = result;
    tabs.push({ name: 'Look up', panel: <LookUp {...{ file, sha256, descriptors }} /> });
  }
  return (
    <section aria-labelledby="result-heading">
      <ResultHead file={file} result={result} entries={entries} onAnother={onAnother} />
      <Summary findings={result.findings} entries={entries} />
      <Tabs label="Parts of the result" tabs={tabs} />
    </section>
  );
}
