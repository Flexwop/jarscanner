import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { VirusTotalLink } from '../VirusTotalLink';
import { askVirusTotal } from './askVirusTotal';
import { forgetKey, keepKey, knownKey } from './keyStore';
import { keyShape, type Reply } from './reply';
import { ReplyView } from './ReplyView';
import styles from '../lookup/Lookup.module.css';

type Problem = 'no-key' | 'not-remembered';
const problemTexts: Record<Problem, string> = {
  'no-key': 'Error: Enter your API key. It has only letters and digits.',
  'not-remembered': 'Warning: This browser does not let the page remember the key.',
};

export function VirusTotalPanel({ sha256 }: { sha256: string }) {
  const [known, setKnown] = useState(knownKey);
  const [reply, setReply] = useState<Reply | 'asking' | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController>(undefined);
  useEffect(() => () => running.current?.abort(), []);

  async function ask(event: SyntheticEvent) {
    event.preventDefault();
    if (reply === 'asking') return;
    const key = known.key.trim();
    if (!keyShape.test(key)) {
      setProblem('no-key');
      input.current?.focus();
      return;
    }
    setProblem(keepKey({ ...known, key }) ? null : 'not-remembered');
    const controller = new AbortController();
    running.current = controller;
    setReply('asking');
    try {
      setReply(await askVirusTotal(sha256, key, controller.signal));
    } catch {
      // closed or key removed in the meantime
    }
  }

  function forget() {
    running.current?.abort();
    forgetKey();
    setKnown({ key: '', isRemembered: false });
    setProblem(null);
    if (reply === 'asking') setReply(null);
    input.current?.focus();
  }

  return (
    <>
      <p>
        VirusTotal has files checked by the engines of many companies. If someone has sent this file
        there before, you can see what they say. You need an account there and its free API key:{' '}
        <a href="/virustotal-key/" target="_blank" rel="noopener">
          how to get a key
        </a>{' '}
        (opens in a new tab).
      </p>
      <form onSubmit={(event) => void ask(event)} className={styles.form}>
        <label className="field-label" htmlFor="virustotal-key">
          Your VirusTotal API key
        </label>
        <input
          ref={input}
          id="virustotal-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={known.key}
          onChange={(event) => setKnown({ ...known, key: event.target.value })}
          aria-invalid={problem === 'no-key' ? true : undefined}
          aria-describedby={problem ? 'virustotal-problem' : undefined}
        />
        {problem && (
          <p id="virustotal-problem" className={problem === 'no-key' ? 'error' : 'warning'}>
            {problemTexts[problem]}
          </p>
        )}
        <p className={styles.option}>
          <input
            id="virustotal-remember"
            type="checkbox"
            checked={known.isRemembered}
            onChange={(event) => setKnown({ ...known, isRemembered: event.target.checked })}
            aria-describedby="virustotal-remember-hint"
          />{' '}
          <label htmlFor="virustotal-remember">Remember on this device</label>
        </p>
        <p className="hint" id="virustotal-remember-hint">
          Otherwise the key is gone when you close this page. A remembered key can be read by anyone
          who uses this browser.
        </p>
        <div className={styles.buttons}>
          <button
            type="submit"
            aria-disabled={reply === 'asking'}
            aria-describedby="virustotal-sends"
          >
            {reply === 'asking' ? 'Asking VirusTotal' : 'Ask VirusTotal'}
          </button>
          {known.key !== '' && (
            <button type="button" onClick={forget}>
              Forget key
            </button>
          )}
        </div>
        <p className="hint" id="virustotal-sends">
          The button sends the SHA-256 of this file and your key to the server of this site, which
          passes both on to virustotal.com and stores neither. The file is not sent.{' '}
          <a href="/privacy/" target="_blank" rel="noopener">
            Privacy
          </a>{' '}
          (opens in a new tab).
        </p>
      </form>
      <div role="status" className={styles.reply}>
        {reply !== null && reply !== 'asking' && <ReplyView reply={reply} />}
      </div>
      <p>
        Without a key: <VirusTotalLink sha256={sha256} />. It sends the hash only.
      </p>
    </>
  );
}
