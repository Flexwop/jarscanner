import { Fragment, useState, type ComponentType } from 'react';
import { published } from '../../scan/rules/published';
import { reports } from '../../scan/rules/reports';
import { indicatorGroups, isNewRule } from '../../scan/rules/catalogue';
import type { Indicator } from '../../scan/rules/indicator';
import { Link } from '../../router/Link';
import { formatDay } from '../scanner/formatDay';
import { SeverityLabel } from '../scanner/SeverityLabel';
import { SourceLinks } from '../scanner/SourceLinks';
import styles from './Rules.module.css';

export default function Rules() {
  // of no use to most people, so not part of the page
  const [Files, setFiles] = useState<ComponentType | 'failed' | null>(null);
  const showFiles = () => {
    import('./files/KnownFiles').then(
      (module) => setFiles(() => module.default),
      () => setFiles('failed'),
    );
  };
  return (
    <>
      <p>
        A match says what the code can do, not what it was written for. No match does not show that
        a file is fine. These are known patterns only, and code can be hidden, encrypted or
        downloaded later.
      </p>
      <p>
        High and Medium are rare in ordinary mods and plugins, and worth a look at the evidence. Low
        and Info are common. The severity given here is the usual one. Text in a file that is not
        code, such as a manual or a settings file, counts one step lower. So does code that nothing
        leads to. Hidden text counts one step higher. Rules marked as new were added last.{' '}
        <Link href="/changes/">What’s new</Link> has the dates.{' '}
        <Link href="/how-it-works/#calls">How the calls are followed</Link>
      </p>
      <h2>Overview</h2>
      {indicatorGroups.map(({ title, indicators }) => (
        <table key={title} className={styles.overview}>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Severity</th>
              <th scope="col">Rule</th>
              <th scope="col">What was found</th>
            </tr>
          </thead>
          <tbody>
            {indicators.map((indicator) => {
              const { id, severity, title: name } = indicator;
              return (
                <tr key={id}>
                  <td>
                    <SeverityLabel severity={severity} />
                  </td>
                  <td>
                    <a href={`#${id}`}>{id}</a>
                  </td>
                  <td>
                    {name}
                    {isNewRule(indicator) && (
                      <>
                        {' '}
                        <span className={styles.new}>New</span>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ))}
      {indicatorGroups.map(({ slug, title, indicators }) => (
        <section key={slug}>
          <h2 id={slug}>{title}</h2>
          {indicators.map((indicator) => (
            <Rule key={indicator.id} indicator={indicator} />
          ))}
        </section>
      ))}
      <h2 id="secrets">How a sign-in is followed</h2>
      <p>
        For CHAIN-001, the scan follows the token of the game and what is read from account files
        until they are sent. <Link href="/how-it-works/#secrets">How, and where that ends</Link>
      </p>
      <h2 id="published">Published indicators</h2>
      <p>
        The texts that IOC-001 looks for, read in the reports from 22 to 26 Dec 2026. They go out of
        date as soon as somebody changes an address, so no other rule uses them. A match says that
        the file has this text in common with the files of the report. The dot in brackets keeps the
        addresses from being opened by mistake.
      </p>
      {reports.map(({ id, name, by, date, sources }) => {
        const { texts = [], packages = [] } = published.find((own) => own.id === id) ?? {};
        return (
          <section key={id} className={styles.rule}>
            <h3>
              {name.charAt(0).toUpperCase() + name.slice(1)}, published by {by}, {date}
            </h3>
            <ul>
              {[...texts, ...packages.map((path) => path.replaceAll('/', '.') + '*')].map(
                (text) => (
                  <li key={text}>
                    <code>{text}</code>
                  </li>
                ),
              )}
            </ul>
            <SourceLinks sources={sources} />
          </section>
        );
      })}
      <h2 id="known-files">Known files</h2>
      <p>
        IOC-002 compares the hash of the whole file with these, copied from reports on 25 Dec 2026.
        A file with one byte changed has another hash.
      </p>
      {Files === null ? (
        <p>
          <button type="button" onClick={showFiles}>
            Show the hashes
          </button>
        </p>
      ) : Files === 'failed' ? (
        <p className="error">Error: The hashes could not be loaded. Reload the page.</p>
      ) : (
        <Files />
      )}
    </>
  );
}

function Rule({ indicator }: { indicator: Indicator }) {
  const { id, severity, title, looksFor, why, legitimateUses, sources, added } = indicator;
  const rows = [
    [
      'Severity',
      <Fragment key={id}>
        <SeverityLabel severity={severity} />
        {added && `, added on ${formatDay(Date.parse(added))}`}
      </Fragment>,
    ],
    ['Looks for', looksFor],
    ['Why it matters', why],
    ['Common legitimate uses', legitimateUses],
  ] as const;
  return (
    <section className={styles.rule}>
      <h3 id={id}>
        {id}: {title}
      </h3>
      <dl>
        {rows.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <SourceLinks sources={sources} />
    </section>
  );
}
