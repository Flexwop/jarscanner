import type { Problem } from '../../scan/problems';
import { displayText } from './displayText';
import { LongList } from './LongList';
import { formatNumber } from './numbers';
import { problemTexts } from './problemTexts';
import styles from './Result.module.css';

export function Problems({ problems }: { problems: Problem[] }) {
  if (problems.length === 0) return <p>None. Every entry and class file could be read.</p>;
  return (
    <ul className={styles.problems}>
      {problems.map((problem) => (
        <ProblemItem key={problem.kind} problem={problem} />
      ))}
    </ul>
  );
}

function ProblemItem({ problem }: { problem: Problem }) {
  const { level, text, code } = problemTexts[problem.kind];
  const examples = problem.examples.filter((example) => example.path !== '');
  const hidden = problem.count - problem.examples.length;
  const items = examples.map(({ path, detail }) => (
    <>
      <code>{displayText(path)}</code>
      {detail && `: ${displayText(detail)}`}
    </>
  ));
  if (hidden > 0) items.push(<>and {formatNumber(hidden)} more</>);
  return (
    <li>
      <span className={level}>
        {level === 'error' ? 'Error' : 'Warning'}: {text(problem.count)}
      </span>{' '}
      <span className={styles.code}>{code}</span>
      <LongList items={items} summary="Show where" />
    </li>
  );
}
