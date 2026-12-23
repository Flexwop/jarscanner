import type { CompareResult } from '../../../scan/compare/protocol';
import { displayText } from '../../scanner/displayText';
import type { Entry } from '../../scanner/entries';
import { LongList } from '../../scanner/LongList';
import { adviceFor, adviceForUnread, type Advice } from '../../scanner/summary/advice';
import { AdviceText, InShort } from '../../scanner/summary/Summary';
import { describeChanges } from './describeComparison';
import {
  dependencyChanges,
  metadataChanges,
  startChanges,
  type ListChange,
} from './metadataChanges';
import styles from '../../scanner/Result.module.css';
import own from './Comparison.module.css';

const withoutNew: Advice = {
  lead: null,
  text: 'If the second file claims to be the same version as the first, nothing in it should be different: ask where it comes from. For an update, compare the changes with what its author says about them. Get mods and plugins from the official page of the project.',
  sources: [],
};

interface ComparisonSummaryProps {
  result: CompareResult;
  added: readonly Entry[] | null;
}

export function ComparisonSummary({ result, added }: ComparisonSummaryProps) {
  const { results, difference, isSame } = result;
  if (isSame) return null;
  const worst = added?.[0]?.main.severity;
  const advice = !added ? adviceForUnread : worst ? adviceFor(worst) : withoutNew;
  const metadata = metadataChanges(results);
  const starts = startChanges(result);
  const dependencies = dependencyChanges(results);
  return (
    <div className={styles.summary}>
      {added && added.length > 0 && (
        <div className={styles.inShort}>
          <h3>What the new findings mean</h3>
          <InShort entries={added} />
        </div>
      )}
      {difference && (
        <div>
          <h3>What changed</h3>
          <ul className={own.sentences}>
            {describeChanges(difference).map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
        </div>
      )}
      <div className={styles.advice}>
        <h3>What you can do</h3>
        <AdviceText advice={advice} />
      </div>
      {difference && (
        <div>
          <h3>What is started and declared</h3>
          {metadata.length + starts.length + dependencies.length + difference.manifest.length ===
            0 && <p>Nothing in the metadata and the manifest is different.</p>}
          <dl className={own.metadata}>
            {metadata.map(({ name, before, after }) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  <Values {...{ before, after }} />
                </dd>
              </div>
            ))}
            <Lines name="Started" lines={starts} />
            <Lines name="Dependencies" lines={dependencies} />
            {difference.manifest.length > 0 && (
              <div>
                <dt>Manifest</dt>
                <dd>
                  <LongList
                    summary={`Show all ${difference.manifest.length} attributes`}
                    items={difference.manifest.map(({ name, before, after }) => (
                      <>
                        {displayText(name)}:{' '}
                        <Values
                          before={displayText(before ?? 'none')}
                          after={displayText(after ?? 'none')}
                        />
                      </>
                    ))}
                  />
                </dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}

function Values({ before, after }: { before: string; after: string }) {
  return (
    <>
      <span className="visually-hidden">was </span>
      {before} <span aria-hidden="true">→</span>
      <span className="visually-hidden">, is now</span> {after}
    </>
  );
}

function Lines({ name, lines }: { name: string; lines: readonly ListChange[] }) {
  if (lines.length === 0) return null;
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        <LongList
          summary={`Show all ${lines.length}`}
          items={lines.map(({ change, kind, target }) => (
            <>
              {change === 'added' ? 'New' : 'Gone'}: {displayText(kind)}{' '}
              <code>{displayText(target)}</code>
            </>
          ))}
        />
      </dd>
    </div>
  );
}
