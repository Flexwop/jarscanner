import { findIndicator } from '../../scan/rules/catalogue';
import { displayText } from './displayText';
import type { Proof } from './proofs';
import styles from './Result.module.css';

const fileOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export function ProofList({ proofs, of }: { proofs: readonly Proof[]; of: string }) {
  if (proofs.length === 0) return null;
  return (
    <ul className={styles.proofs} aria-label={`Found for ${of}`}>
      {proofs.map(({ rule, place }) => (
        <li key={rule}>
          <span>{findIndicator(rule)?.title ?? rule}</span>
          <code>{displayText(place.found)}</code>
          {place.path !== '' && <span>in {displayText(fileOf(place.path))}</span>}
        </li>
      ))}
    </ul>
  );
}
