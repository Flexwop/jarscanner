import { lazy, Suspense, useState } from 'react';
import type { Finding } from '../../../scan/findings';
import { displayText } from '../displayText';
import type { Entry } from '../entries';
import { SourceLinks } from '../SourceLinks';
import { stepsFor } from './steps';
import { adviceFor, adviceForUnread, type Advice } from './advice';
import { summarize } from './summarize';
import styles from '../Result.module.css';

const German = lazy(() => import('./GermanSummary'));

interface SummaryProps {
  findings: Finding[] | null;
  entries: readonly Entry[];
}

export function Summary({ findings, entries }: SummaryProps) {
  const [isGerman, setGerman] = useState(false);
  const advice = findings ? adviceFor(findings[0]?.severity ?? null) : adviceForUnread;
  return (
    <>
      <p>
        <button
          type="button"
          lang={isGerman ? 'en' : 'de'}
          className={styles.language}
          onClick={() => setGerman(!isGerman)}
        >
          {isGerman ? 'Show this in English' : 'Auf Deutsch erklären'}
        </button>
      </p>
      {isGerman ? (
        <Suspense fallback={<p>Loading.</p>}>
          <German {...{ findings, entries }} />
        </Suspense>
      ) : (
        <div className={styles.summary}>
          {findings && (
            <div className={styles.inShort}>
              <h3>In short</h3>
              <InShort entries={entries} />
            </div>
          )}
          <div className={styles.advice}>
            <h3>What you can do</h3>
            <AdviceText advice={advice} />
            <Steps steps={stepsFor(findings ?? [])} />
          </div>
        </div>
      )}
    </>
  );
}

function Steps({ steps }: { steps: ReturnType<typeof stepsFor> }) {
  if (steps.length === 0) return null;
  return (
    <details>
      <summary>If you already ran it: step by step</summary>
      <ol>
        {steps.map(({ key, text }) => (
          <li key={key}>{text}</li>
        ))}
      </ol>
    </details>
  );
}

export function InShort({ entries }: Pick<SummaryProps, 'entries'>) {
  return (
    <p>
      {summarize(entries).map((sentence, index) => (
        <span key={index}>
          {index > 0 && ' '}
          {sentence.map((part, at) =>
            typeof part === 'string' ? part : <code key={at}>{displayText(part.code)}</code>,
          )}
        </span>
      ))}
    </p>
  );
}

export function AdviceText({ advice: { lead, text, sources } }: { advice: Advice }) {
  return (
    <>
      <p>
        {lead && <strong>{lead}</strong>} {text}
      </p>
      {sources.length > 0 && <SourceLinks sources={sources} />}
    </>
  );
}
