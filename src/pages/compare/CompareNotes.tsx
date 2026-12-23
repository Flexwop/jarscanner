import styles from './Compare.module.css';

export function CompareNotes() {
  return (
    <div className={styles.columns}>
      <div>
        <h2>What it shows</h2>
        <ul>
          <li>Findings that only the second file has, before everything else.</li>
          <li>
            Classes, methods and files that are new, gone or changed. Only the content counts, not
            the date. A changed method opens as a list of instructions.
          </li>
          <li>
            New texts and addresses, and new places where a loader, a server or Java starts code.
          </li>
          <li>What the metadata says differently, and which jars inside the jar changed.</li>
        </ul>
      </div>
      <div>
        <h2>What it does not show</h2>
        <ul>
          <li>
            Whether the first file is the original. Get it from the page its author links to.
            Comparing with another altered copy says nothing.
          </li>
          <li>
            Whether a change is fine. Updates can bring harmful code too, and code that is
            downloaded later is in neither file.
          </li>
          <li>
            Much about obfuscated builds. If everything was renamed, nearly every class is
            different.
          </li>
        </ul>
      </div>
    </div>
  );
}
