import { Link } from '../../router/Link';
import { indicatorGroups } from '../../scan/rules/catalogue';
import { formatDay } from '../scanner/formatDay';
import { count } from '../scanner/numbers';
import { changelog } from './changelog';
import styles from './Changes.module.css';

const rules = indicatorGroups.flatMap(({ indicators }) => indicators);

export default function Changes() {
  return (
    <>
      <h2 id="checks">What is checked right now</h2>
      <p>
        {count(rules.length, 'rule')} in {count(indicatorGroups.length, 'group')}. Each one looks
        for something that harmful mods are known to do and says what else it can mean. The list is
        not complete. A file without a match can still be harmful.
      </p>
      <ul className={styles.groups}>
        {indicatorGroups.map(({ slug, title, about, indicators }) => (
          <li key={slug}>
            <h3>
              <Link href={`/rules/#${slug}`}>{title}</Link>
            </h3>
            <span className={styles.count}>{count(indicators.length, 'rule')}</span>
            <p>{about}</p>
          </li>
        ))}
      </ul>
      <p>
        Besides the rules, the page shows what the file declares about itself, its hashes, and what
        could not be read or is put together in an odd way.{' '}
        <Link href="/how-it-works/">How it works</Link>
      </p>

      <h2 id="added">What was added</h2>
      {changelog.map(({ date, items }) => {
        const added = rules.filter((rule) => rule.added === date);
        return (
          <section key={date} className={styles.day}>
            <h3>
              <time dateTime={date}>{formatDay(Date.parse(date))}</time>
            </h3>
            <ul>
              {items.map(({ text, link }) => (
                <li key={text}>
                  {text} {link && <Link href={link.href}>{link.name}</Link>}
                </li>
              ))}
              {added.length > 0 && (
                <li>
                  {count(added.length, 'new rule')}:
                  <ul>
                    {added.map(({ id, title }) => (
                      <li key={id}>
                        {title} <Link href={`/rules/#${id}`}>{id}</Link>
                      </li>
                    ))}
                  </ul>
                </li>
              )}
            </ul>
          </section>
        );
      })}
    </>
  );
}
