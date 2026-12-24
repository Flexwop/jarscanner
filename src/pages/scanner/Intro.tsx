import { Link } from '../../router/Link';
import { SeverityLabel } from './SeverityLabel';
import styles from './Scanner.module.css';

const examples = [
  ['high', 'Reads your Minecraft login and sends it to a web address'],
  ['medium', 'Downloads code and runs it'],
  ['info', 'Connects to the internet'],
] as const;

export function Intro() {
  return (
    <>
      <div className={styles.intro}>
        <section>
          <h2>How it works</h2>
          <ol className={styles.steps}>
            <li>Drop in a mod, plugin or mods folder.</li>
            <li>The scanner reads the code in your browser. Nothing is run or sent.</li>
            <li>You see what stands out and why.</li>
          </ol>
        </section>
        <section>
          <h2>What a result can look like</h2>
          <ul className={styles.example}>
            {examples.map(([severity, text]) => (
              <li key={severity}>
                <SeverityLabel severity={severity} />
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <p className="hint">An example. No findings is no promise.</p>
        </section>
      </div>
      <p>
        Every <Link href="/rules/">rule</Link> is public, so is the{' '}
        <a href="https://github.com/Flexwop/jarscanner">source code</a>, and it is{' '}
        <Link href="/how-it-works/#real-files">tried on real harmful files</Link>.
      </p>
    </>
  );
}
