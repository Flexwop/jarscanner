import { Fragment } from 'react';
import { reports } from '../../scan/rules/published';
import { indicatorGroups, isNewRule } from '../../scan/rules/catalogue';
import type { Indicator } from '../../scan/rules/indicator';
import { Link } from '../../router/Link';
import { formatDay } from '../scanner/formatDay';
import { SeverityLabel } from '../scanner/SeverityLabel';
import { SourceLinks } from '../scanner/SourceLinks';
import styles from './Rules.module.css';

export default function Rules() {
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
        For CHAIN-001, the scan starts where the code gets the token of the game or opens an account
        file. It follows whatever is made from it: a longer text, an encoded or encrypted one, a
        list, a request. That goes into other methods and back, into fields and every method that
        reads them, and into code that runs later. It ends where the secret is written to a
        connection or sent with a request. A helper that sends one thing to Mojang and another one
        elsewhere is looked at once for each.
      </p>
      <p>This is where it ends without an answer, so a secret can still get out unseen:</p>
      <ul>
        <li>
          through a file, a database, the clipboard, another program, a native library or a message
          to the game server you are on;
        </li>
        <li>
          through a method that is chosen while the code runs: by a name that is not known, by one
          of more than eight possible classes, or by a method of the file (REFL-002);
        </li>
        <li>
          through a library that the scan does not know by name, if it neither gives back what it
          got nor is called like something that sends;
        </li>
        <li>
          through a condition: code that looks at each letter and sends another one for it passes on
          the token without a value going from one to the other;
        </li>
        <li>
          when it takes more than 12 calls one inside the other, or more steps than a scan has.
        </li>
      </ul>
      <p>
        Fields are not told apart by object. If two objects of one class have two addresses, both
        count for both. An ordinary mod can get a Medium finding from that. The scan takes for
        granted that the token is in the right place in anything that belongs to Minecraft or
        Mojang’s own libraries. If the token could not be followed to its end, the rule falls back
        to parts that are only a few calls apart, and the finding says so.
      </p>
      <h2 id="published">Published indicators</h2>
      <p>
        The texts that IOC-001 looks for, read in the reports on 22 Dec 2026. They go out of date as
        soon as somebody changes an address, so no other rule uses them. A match says that the file
        has this text in common with the files of the report. The dot in brackets keeps the
        addresses from being opened by mistake.
      </p>
      {reports.map(({ id, name, by, date, sources, texts, packages = [] }) => (
        <section key={id} className={styles.rule}>
          <h3>
            {name.charAt(0).toUpperCase() + name.slice(1)}, published by {by}, {date}
          </h3>
          <ul>
            {[...texts, ...packages.map((path) => path.replaceAll('/', '.') + '*')].map((text) => (
              <li key={text}>
                <code>{text}</code>
              </li>
            ))}
          </ul>
          <SourceLinks sources={sources} />
        </section>
      ))}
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
