import { Link } from '../../router/Link';
import styles from '../how-it-works/HowItWorks.module.css';

/** steps and limits checked against their docs on 22 Dec 2026 */
export default function VirusTotalKey() {
  return (
    <>
      <p>
        VirusTotal checks files with the engines of many companies and keeps the results. With your
        own API key, <Link href="/">the scanner</Link> can show what they say about your jar, if
        someone has sent the same file there before. The key is free and optional.
      </p>

      <h2>Getting the key</h2>
      <ol className={styles.list}>
        <li>
          Create an account at{' '}
          <a href="https://www.virustotal.com/gui/join-us">virustotal.com/gui/join-us</a>.
        </li>
        <li>
          Open the email that VirusTotal sends you and follow the link in it. The key does not work
          before that.
        </li>
        <li>Sign in at virustotal.com.</li>
        <li>
          Open the menu under your user name at the top right and choose “API key”. The address of
          that page is{' '}
          <a href="https://www.virustotal.com/gui/my-apikey">virustotal.com/gui/my-apikey</a>.
        </li>
        <li>Copy the key.</li>
        <li>
          Scan your jar here, open the tab “Look up” in the result, paste the key and press “Ask
          VirusTotal”.
        </li>
      </ol>

      <h2>What a free key allows</h2>
      <ul className={styles.list}>
        <li>4 requests per minute and 500 per day. Each press of the button is one request.</li>
        <li>
          No use in commercial products or services, and none in a business that does not send new
          files to VirusTotal itself.
        </li>
        <li>One account per person: a second one to get around the limits is not allowed.</li>
      </ul>
      <p>
        The page with your key also shows how much of this you have used. The day starts again at
        00:00 UTC.
      </p>

      <h2>Looking after the key</h2>
      <ul className={styles.list}>
        <li>
          Do not give it to anyone. Whoever has it can do everything at VirusTotal that you can.
        </li>
        <li>
          The scanner forgets it when you close the page. With “Remember on this device” it stays in
          this browser until you press “Forget key”. Do not use that on a computer you share.
        </li>
        <li>
          It passes through the server of this site. What that means is on the page{' '}
          <Link href="/privacy/">Privacy</Link>.
        </li>
      </ul>

      <h2>Reading the answer</h2>
      <p>
        “3 of 60 engines flag this file” is what others say, not a result of this scanner. Engines
        can be wrong both ways. Some flag ordinary mods, and new or changed files are often flagged
        by none. If VirusTotal does not know a file, that only means it was never sent there. The
        scanner does not send it either.
      </p>

      <h2>Sources</h2>
      <ul className={styles.list}>
        <li>
          <a href="https://docs.virustotal.com/docs/please-give-me-an-api-key">
            VirusTotal: Please give me an API key
          </a>
        </li>
        <li>
          <a href="https://docs.virustotal.com/reference/public-vs-premium-api">
            VirusTotal: Public vs Premium API
          </a>
        </li>
        <li>
          <a href="https://docs.virustotal.com/reference/authentication">
            VirusTotal: Authentication
          </a>
        </li>
        <li>
          <a href="https://docs.virustotal.com/docs/consumption-quotas-handled">
            VirusTotal: How consumption quotas are handled
          </a>
        </li>
      </ul>
    </>
  );
}
