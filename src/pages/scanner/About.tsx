import { Link } from '../../router/Link';
import { defaultLimits } from '../../scan/limits';
import { formatBytes, formatNumber } from './numbers';
import styles from './Scanner.module.css';

export default function About() {
  return (
    <div className={styles.columns}>
      <div>
        <h2>What it does</h2>
        <ul className={styles.notes}>
          <li>
            Reads .jar, .mrpack and .zip files, one or a whole folder, including jars inside jars.
          </li>
          <li>Shows name, version, authors, mod loader and Java version.</li>
          <li>
            Checks code, texts and files against public <Link href="/rules/">rules</Link>, each with
            its place in the file, a reason and a source.
          </li>
          <li>Lets you read every entry and class, and computes SHA-256, SHA-1 and MD5.</li>
          <li>
            Only if you ask, the scanner looks up the file’s hash at Modrinth, or at VirusTotal with{' '}
            <Link href="/virustotal-key/">your own key</Link>.{' '}
            <Link href="/privacy/">What is sent then</Link>
          </li>
        </ul>
      </div>
      <div>
        <h2>What it does not do</h2>
        <ul className={styles.notes}>
          <li>
            It gives no verdict. Ordinary mods match some rules too, new harmful code may match
            none.
          </li>
          <li>
            It will never tell you that a file is fine. Code can be hidden or downloaded later.
          </li>
        </ul>

        <h2>Limits</h2>
        <p>
          Files up to {formatBytes(defaultLimits.fileBytes)} with up to{' '}
          {formatNumber(defaultLimits.entries)} entries, {formatBytes(defaultLimits.totalBytes)}{' '}
          unpacked in total. All limits: <Link href="/how-it-works/">How it works</Link>.
        </p>
      </div>
    </div>
  );
}
