import { useEffect, useRef } from 'react';
import { CopyButton } from '../../components/CopyButton';
import type { ScanResult } from '../../scan/messages';
import { Link } from '../../router/Link';
import { keepForComparison } from '../compare/kept';
import { displayText } from './displayText';
import type { Entry } from './entries';
import { distinct } from './Facts';
import { formatNames } from './formatNames';
import { describeResult } from './headline';
import { formatBytes, formatNumber } from './numbers';
import { reportUrl } from './reportUrl';
import { SeverityCounts } from './SeverityCounts';
import { VirusTotalLink } from './VirusTotalLink';
import styles from './Result.module.css';

interface ResultHeadProps {
  file: File;
  result: ScanResult;
  entries: readonly Entry[];
  onAnother?: (() => void) | undefined;
}

export function ResultHead({ file, result, entries, onAnother }: ResultHeadProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // otherwise keyboard focus stays above the result
  useEffect(() => heading.current?.focus(), []);

  const { headline, note } = describeResult(result);
  const { hashes, descriptors, classes } = result;
  const facts = [
    ['Size', formatBytes(file.size)],
    ['Type', distinct(descriptors.map(({ format }) => formatNames[format])) || 'Unknown'],
    ['Classes', formatNumber(classes)],
  ] as const;
  return (
    <div className={styles.head} data-worst={result.findings?.[0]?.severity}>
      <SeverityCounts entries={result.findings && entries} />
      <div className={styles.identity}>
        <div className={styles.title}>
          <h2 id="result-heading" ref={heading} tabIndex={-1}>
            <span className="visually-hidden">Result for</span> {displayText(file.name)}
          </h2>
          <div className={styles.actions}>
            <Link href="/compare/" onClick={() => keepForComparison(file)}>
              Compare with another file
            </Link>
            {onAnother && (
              <button type="button" onClick={onAnother}>
                Scan another file
              </button>
            )}
          </div>
        </div>
        <p className={styles.headline}>{headline}</p>
        <p className="hint">{note}</p>
        <p className="hint">
          <a href={reportUrl(entries)} target="_blank" rel="noreferrer">
            Report a wrong or unclear finding on GitHub
          </a>{' '}
          (needs an account, only rule numbers are filled in)
        </p>
        <dl className={styles.keyFacts}>
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          {hashes && (
            <div className={styles.wide}>
              <dt>SHA-256</dt>
              <dd>
                <code>{hashes.sha256}</code>
                <CopyButton text={hashes.sha256} what="SHA-256" />
                <VirusTotalLink sha256={hashes.sha256} />
              </dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}
