import { useEffect, useRef } from 'react';
import type { CompareResult } from '../../../scan/compare/protocol';
import { displayText } from '../../scanner/displayText';
import type { Entry } from '../../scanner/entries';
import { distinct } from '../../scanner/Facts';
import { formatBytes, formatNumber } from '../../scanner/numbers';
import { SeverityCounts } from '../../scanner/SeverityCounts';
import type { FilePair } from '../useCompare';
import { describeComparison } from './describeComparison';
import styles from '../../scanner/Result.module.css';
import own from './Comparison.module.css';

interface ComparisonHeadProps {
  files: FilePair;
  result: CompareResult;
  added: readonly Entry[] | null;
}

export function ComparisonHead({ files, result, added }: ComparisonHeadProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // otherwise keyboard focus stays above the result
  useEffect(() => heading.current?.focus(), []);

  const { headline, note } = describeComparison(result);
  const { results } = result;
  const row = (name: string, valueOf: (index: 0 | 1) => string) =>
    [name, valueOf(0), valueOf(1)] as const;
  const versionOf = (index: 0 | 1) => {
    const mods = results[index].descriptors.flatMap((descriptor) => descriptor.mods);
    return `${distinct(mods.map((mod) => mod.name))} ${distinct(mods.map((mod) => mod.version))}`;
  };
  const rows = [
    row('Name', (index) => displayText(files[index].name)),
    row('Says it is', (index) => versionOf(index).trim() || 'Not declared'),
    row('Size', (index) => formatBytes(files[index].size)),
    row('Classes', (index) => formatNumber(results[index].classes)),
    row('SHA-256', (index) => results[index].hashes?.sha256 ?? 'Not computed'),
  ];
  return (
    <div className={styles.head} data-worst={added?.[0]?.main.severity}>
      <SeverityCounts entries={added} areNew />
      <div className={styles.identity}>
        <h2 id="comparison-heading" ref={heading} tabIndex={-1}>
          What is different
        </h2>
        <p className={styles.headline}>{headline}</p>
        <p className="hint">{note}</p>
        <table className={own.files}>
          <thead>
            <tr>
              <td />
              <th scope="col">First file</th>
              <th scope="col">Second file</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, first, second]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{name === 'SHA-256' ? <code>{first}</code> : first}</td>
                <td>{name === 'SHA-256' ? <code>{second}</code> : second}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
