import { groupFindings } from '../../scanner/entries';
import type { CompareResult } from '../../../scan/compare/protocol';
import { Problems } from '../../scanner/Problems';
import { formatNumber } from '../../scanner/numbers';
import { Tabs, type Tab } from '../../scanner/Tabs';
import type { FilePair } from '../useCompare';
import type { Answers } from './answers';
import { ChangedClasses } from './ChangedClasses';
import { ChangedFiles } from './ChangedFiles';
import { ComparedFindings } from './ComparedFindings';
import { ComparisonHead } from './ComparisonHead';
import { ComparisonSummary } from './ComparisonSummary';
import { groupChanges } from './groupChanges';
import { NewTexts } from './NewTexts';

export { connectAnswers } from './answers';
export { describeComparison } from './describeComparison';

export interface ComparisonProps {
  files: FilePair;
  result: CompareResult;
  answers: Answers;
}

export function Comparison({ files, result, answers }: ComparisonProps) {
  const { results, difference } = result;
  const groups = groupChanges(result);
  const added = groups && groupFindings(groups.added);
  const tabs: Tab[] = [];
  const total = (counts: Record<string, number>, ...without: string[]) =>
    formatNumber(
      Object.entries(counts).reduce((sum, [name, n]) => sum + (without.includes(name) ? 0 : n), 0),
    );
  if (groups) {
    tabs.push({
      name: 'Findings',
      ...(!result.isSame && { note: `(${added?.length} new)` }),
      panel: <ComparedFindings {...{ groups, result, answers }} />,
    });
  }
  if (difference) {
    tabs.push(
      {
        name: 'Classes',
        note: `(${total(difference.classes, 'rebuilt')})`,
        panel: <ChangedClasses difference={difference} answers={answers} />,
      },
      {
        name: 'Files',
        note: `(${total(difference.files)})`,
        panel: <ChangedFiles answers={answers} />,
      },
      {
        name: 'Texts',
        note: `(${formatNumber(difference.texts)} new)`,
        panel: <NewTexts difference={difference} answers={answers} />,
      },
    );
  }
  if (results.some(({ problems }) => problems.length > 0)) {
    tabs.push({ name: 'Problems', panel: <BothProblems results={results} /> });
  }
  return (
    <section aria-labelledby="comparison-heading">
      <ComparisonHead files={files} result={result} added={added} />
      <ComparisonSummary result={result} added={added} />
      <Tabs label="Parts of the comparison" tabs={tabs} />
    </section>
  );
}

function BothProblems({ results: [first, second] }: Pick<CompareResult, 'results'>) {
  return (
    <>
      <h3>Reading the first file</h3>
      <Problems problems={first.problems} />
      <h3>Reading the second file</h3>
      <Problems problems={second.problems} />
    </>
  );
}
