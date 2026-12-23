import { displayText } from '../displayText';
import { formatDay } from '../formatDay';
import { Answer } from '../lookup/Answer';
import { formatNumber } from '../numbers';
import styles from '../Result.module.css';
import type { Failure, Reply, Report } from './reply';

const failureTexts: Record<Failure, string> = {
  'bad-request': 'The question was not accepted. This is a bug in this page.',
  'wrong-key':
    'VirusTotal does not accept this key. Copy it again, and check that you have confirmed your account with the link in their email.',
  'not-allowed': 'VirusTotal does not allow this key to look up files.',
  'too-many':
    'Too many requests. A free key allows 4 per minute and 500 per day. The count for the day starts again at 00:00 UTC.',
  timeout: 'VirusTotal took too long to answer. Try again later.',
  unavailable: 'VirusTotal could not be asked. Try again later.',
};

/** worded as their result, never as ours */
export function ReplyView({ reply }: { reply: Reply }) {
  switch (reply.status) {
    case 'found':
      return <Found report={reply} />;
    case 'unknown-file':
      return (
        <Answer kind="unknown" title="VirusTotal does not know this file.">
          <p>Nobody has sent it there yet. That says nothing about what it does.</p>
        </Answer>
      );
    default:
      return <Answer kind="failed" title={`Error: ${failureTexts[reply.status]}`} />;
  }
}

function Found({ report: { malicious, suspicious, engines, verdicts, date } }: { report: Report }) {
  if (engines === 0) {
    return (
      <Answer
        kind="unknown"
        title="VirusTotal knows this file, but no engine there has checked it."
      />
    );
  }
  const flags = malicious + suspicious;
  const more = flags - verdicts.length;
  return (
    <Answer
      kind={flags > 0 ? 'flagged' : 'known'}
      title={`${formatNumber(flags)} of ${formatNumber(engines)} engines on VirusTotal flag this file.`}
    >
      {(suspicious > 0 || date !== null) && (
        <p>
          {suspicious > 0 && `${formatNumber(suspicious)} of them only call it suspicious. `}
          {date !== null && `They last checked it on ${formatDay(date * 1000)}.`}
        </p>
      )}
      <p>
        {flags > 0
          ? 'This is their judgement, not ours. Engines can be wrong, above all if only one or two of many flag a file.'
          : 'This does not show that the file is fine. Engines often do not recognise new or changed files.'}
      </p>
      {verdicts.length > 0 && (
        <table className={styles.facts}>
          <thead>
            <tr>
              <th scope="col">Engine</th>
              <th scope="col">What it calls the file</th>
            </tr>
          </thead>
          <tbody>
            {verdicts.map(({ engine, result }) => (
              <tr key={engine}>
                <td>{displayText(engine)}</td>
                <td>{displayText(result) || 'No name given'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {more > 0 && <p className="hint">and {formatNumber(more)} more</p>}
    </Answer>
  );
}
