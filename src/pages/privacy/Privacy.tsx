import { Link } from '../../router/Link';
import styles from '../how-it-works/HowItWorks.module.css';

/** keep in sync with netlify/functions/ and keyStore.ts */
export default function Privacy() {
  return (
    <>
      <h2>Your file</h2>
      <p>
        It is read in your browser. The file, its file name and the result of the scan are not sent
        anywhere. The page only sends something about it if you ask Modrinth or VirusTotal: a hash,
        and to Modrinth possibly the id and name that the file declares.
      </p>

      <h2>Opening the pages</h2>
      <p>
        The site is hosted by Netlify, Inc. in the United States. As with every website, its servers
        receive your IP address, the address of the page, the time and what your browser says about
        itself. Netlify writes this into access logs. According to its{' '}
        <a href="https://www.netlify.com/pdf/netlify-dpa.pdf">data processing agreement</a> they are
        kept for 30 days, and for up to 13 months in an archive.
      </p>
      <p>This site has no analytics, sets no cookies and loads nothing from other sites.</p>
      <p>
        So that it also works offline, your browser keeps a copy of the files of this site. It has
        nothing about you or the files you scan.
      </p>

      <h2>Asking Modrinth</h2>
      <p>This happens only if you press “Ask Modrinth”. The choice is not remembered. Then</p>
      <ul className={styles.list}>
        <li>
          your browser computes the SHA-512 of the file and sends it to a function of this site,
          which runs at Netlify;
        </li>
        <li>
          if no file at Modrinth has this SHA-512, your browser also sends up to three names, made
          from the id and name that the file declares. They are listed next to the button before you
          press it;
        </li>
        <li>
          the function asks api.modrinth.com and gives you a part of the answer. Modrinth sees a
          request from the server that names this site, not your IP address;
        </li>
        <li>
          the function stores and logs nothing. As with VirusTotal below, the hash and names are in
          the request headers, which Netlify’s request logs could contain. Netlify also counts
          requests per IP address.
        </li>
      </ul>
      <p>
        If you never published a mod, its declared name can say more than its hash. The links to
        Modrinth open its website, which then sees your IP address; it has a{' '}
        <a href="https://modrinth.com/legal/privacy">privacy policy</a>.
      </p>

      <h2>Asking VirusTotal</h2>
      <p>This happens only if you enter an API key and press “Ask VirusTotal”. Then</p>
      <ul className={styles.list}>
        <li>
          your browser sends the SHA-256 of the file and your key to a function of this site, which
          runs at Netlify;
        </li>
        <li>
          the function sends both to virustotal.com and gives you a part of the answer. VirusTotal
          sees whose key it is, but the request comes from the server, not from your IP address;
        </li>
        <li>
          the function stores and logs neither of them. They are in the request headers, not in the
          web address. Netlify carries the request and counts requests per IP address, to stop too
          many of them. According to its agreement, its request logs can contain headers. This site
          cannot rule that out.
        </li>
      </ul>
      <p>
        A SHA-256 does not contain the file, but anyone who has the same file can recognise it.
        VirusTotal{' '}
        <a href="https://docs.virustotal.com/reference/api-search">
          adds what is looked up to its own data
        </a>
        , which others can see, and has a{' '}
        <a href="https://docs.virustotal.com/docs/privacy-policy">privacy notice</a>. The links
        “Look up on VirusTotal” open its website, which then sees the hash and your IP address.
      </p>

      <h2>On your device</h2>
      <p>
        Nothing is stored unless you choose “Remember on this device” for your key. The key is then
        kept in the local storage of this browser, under the name <code>virustotal-key</code>, until
        you press “Forget key” or delete the data of this site. How to get a key is on{' '}
        <Link href="/virustotal-key/">its own page</Link>.
      </p>
    </>
  );
}
