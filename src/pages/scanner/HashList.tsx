import { CopyButton } from '../../components/CopyButton';
import type { Hashes } from '../../scan/hash/hashFile';
import styles from './Result.module.css';

export function HashList({ hashes }: { hashes: Hashes | null }) {
  if (!hashes) return <p>Not computed: the file is too large, or the browser could not do it.</p>;
  const rows = [
    ['SHA-256', hashes.sha256],
    ['SHA-1', hashes.sha1],
    ['MD5', hashes.md5],
  ] as const;
  return (
    <>
      <dl className={styles.hashes}>
        {rows.map(([name, hash]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <code>{hash}</code>
              <CopyButton text={hash} what={name} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="hint">
        Compare the hash with the one the author has published, or use the tab “Look up”.
      </p>
    </>
  );
}
