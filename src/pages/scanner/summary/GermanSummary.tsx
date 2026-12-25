import type { Finding } from '../../../scan/findings';
import type { Entry } from '../entries';
import { SourceLinks } from '../SourceLinks';
import { adviceFor } from './advice';
import { germanAdvice, germanSteps, germanSummary } from './german';
import { stepsFor } from './steps';
import styles from '../Result.module.css';

interface GermanSummaryProps {
  findings: Finding[] | null;
  entries: readonly Entry[];
}

export default function GermanSummary({ findings, entries }: GermanSummaryProps) {
  const worst = findings?.[0]?.severity ?? null;
  const { lead, text } = germanAdvice[findings ? (worst ?? 'none') : 'unread'];
  const sources = findings ? adviceFor(worst).sources : [];
  const steps = stepsFor(findings ?? []);
  const summary = germanSummary(entries);
  return (
    <div className={styles.summary} lang="de">
      {findings && (
        <div className={styles.inShort}>
          <h3>In Kürze</h3>
          {summary.abilities.length > 0 && (
            <>
              <p>Der Code in dieser Datei kann:</p>
              <ul>
                {summary.abilities.map((ability) => (
                  <li key={ability}>{ability}</li>
                ))}
              </ul>
            </>
          )}
          {summary.facts.map((fact) => (
            <p key={fact}>{fact}</p>
          ))}
          {summary.more > 0 && <p>Weitere Punkte stehen unten bei den Funden.</p>}
          {!summary.hasMatch && <p>Keine Regel hat angeschlagen.</p>}
          {summary.hasMatch && summary.isOrdinary && (
            <p>Viele gewöhnliche Mods und Plugins können das auch.</p>
          )}
        </div>
      )}
      <div className={styles.advice}>
        <h3>Was du tun kannst</h3>
        <p>
          {lead && <strong>{lead}</strong>} {text}
        </p>
        {sources.length > 0 && <SourceLinks sources={sources} />}
        {steps.length > 0 && (
          <details>
            <summary>Falls du sie schon gestartet hast: Schritt für Schritt</summary>
            <ol>
              {steps.map(({ key }) => (
                <li key={key}>{germanSteps[key]}</li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </div>
  );
}
