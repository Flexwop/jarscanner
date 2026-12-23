import { Link } from '../../router/Link';
import { defaultLimits } from '../../scan/limits';
import { formatBytes, formatNumber } from './numbers';
import styles from './Scanner.module.css';

export function About() {
  return (
    <div className={styles.columns}>
      <div>
        <h2>What it does</h2>
        <ul className={styles.notes}>
          <li>
            Reads every entry and Java class in the .jar, including jars inside the jar. Modrinth
            modpacks (.mrpack) and .zip files with mods work too, but not what a pack downloads
            later. Several files or a folder become a list with the most serious file first.
          </li>
          <li>
            Shows the mod loader or server the file is for, its declared name, version, authors and
            dependencies, and the Java version it was compiled for.
          </li>
          <li>
            Compares the code, texts and files inside with a list of{' '}
            <Link href="/rules/">rules</Link> for things that harmful mods are known to do: download
            and run code, start programs, look for account files, hide text. Each match comes with
            the place in the file, the reason and a source.
          </li>
          <li>
            Lets you look at every entry, every text in the code and the instructions of every
            class, with the place of a finding marked.
          </li>
          <li>Lists what could not be read or is put together in an odd way.</li>
          <li>
            Computes SHA-256, SHA-1 and MD5, to compare with a published one or look up elsewhere.
          </li>
          <li>
            Runs in your browser. The file is not sent anywhere and nothing in it is executed. Only
            if you ask for it, the scanner looks up its hash at Modrinth, or at VirusTotal with{' '}
            <Link href="/virustotal-key/">your own key</Link>.{' '}
            <Link href="/privacy/">What is sent then</Link>
          </li>
        </ul>
      </div>
      <div>
        <h2>What it does not do</h2>
        <ul className={styles.notes}>
          <li>
            It gives no verdict. Ordinary mods match some rules too, and new kinds of harmful code
            match none.
          </li>
          <li>
            It will never tell you that a file is fine. Code can be hidden, encrypted or downloaded
            after the game starts, and no check of the file alone can see that.
          </li>
        </ul>

        <h2>Limits</h2>
        <p>
          Files up to {formatBytes(defaultLimits.fileBytes)} with up to{' '}
          {formatNumber(defaultLimits.entries)} entries, {formatBytes(defaultLimits.totalBytes)}{' '}
          unpacked in total. If a scan stops at a limit, the result says what was left out. All
          limits are listed on <Link href="/how-it-works/">How it works</Link>.
        </p>
      </div>
    </div>
  );
}
