import type { Evidence, Finding } from '../../scan/findings';
import { findIndicator } from '../../scan/rules/catalogue';
import { CodeToggle } from './contents/CodeToggle';
import type { Contents } from './contents/contentsClient';
import { TextView } from './contents/TextView';
import { Toggle } from './contents/Toggle';
import { otherPlaces, type Entry } from './entries';
import { LongList } from './LongList';
import { formatNumber } from './numbers';
import { Place } from './Place';
import { SeverityLabel } from './SeverityLabel';
import { SourceLinks } from './SourceLinks';
import styles from './Result.module.css';

interface FindingEntryProps {
  entry: Entry;
  contents: Contents;
  noteFor?: (finding: Finding) => string | null;
}

export function FindingEntry({ entry, contents, noteFor }: FindingEntryProps) {
  const { main, related } = entry;
  const { id, count } = main;
  return (
    <details
      className={styles.finding}
      data-severity={main.severity}
      aria-labelledby={`finding-${id}`}
    >
      <summary>
        <h4 id={`finding-${id}`}>
          <RowTitle finding={main} />
        </h4>
        <span className={styles.places}>
          {formatNumber(count)}
          <span> {count === 1 ? 'place' : 'places'}</span>
        </span>
      </summary>
      <dl className={styles.about}>
        <Description {...{ contents, noteFor }} finding={main} places={main.evidence} />
        {related.length > 0 && (
          <div>
            <dt>Also matched, about the same code</dt>
            <dd>
              {related.map((finding) => (
                <details key={finding.id} className={styles.related}>
                  <summary>
                    <RowTitle finding={finding} />
                  </summary>
                  <dl className={styles.about}>
                    <Description
                      finding={finding}
                      places={otherPlaces(finding, entry)}
                      {...{ contents, noteFor }}
                    />
                  </dl>
                </details>
              ))}
            </dd>
          </div>
        )}
      </dl>
    </details>
  );
}

function RowTitle({ finding: { id, severity } }: { finding: Finding }) {
  return (
    <>
      <span>
        <SeverityLabel severity={severity} />
        <span className="visually-hidden">:</span>
      </span>{' '}
      <span className={styles.name}>
        {findIndicator(id)?.title ?? 'A rule this page does not know'}
      </span>{' '}
      <span className={styles.code}>{id}</span>
    </>
  );
}

interface DescriptionProps {
  finding: Finding;
  places: Evidence[];
  contents: Contents;
  noteFor?: ((finding: Finding) => string | null) | undefined;
}

function Description({ finding, places, contents, noteFor }: DescriptionProps) {
  const { id, count, evidence, unreached, link } = finding;
  const indicator = findIndicator(id);
  const note = noteFor?.(finding);
  const left = count - evidence.length;
  const items = places.map((place, index) => (
    <>
      <Place place={place} />
      {isInClass(place) && (
        <>
          <br />
          <CodeToggle contents={contents} target={place} heading="h5">
            Show code{' '}
            <span className="visually-hidden">
              of place {index + 1} of {id}
            </span>
          </CodeToggle>
        </>
      )}
      {isInTextFile(place) && (
        <>
          <br />
          <Toggle
            view={(onClose) => (
              <TextView
                contents={contents}
                target={{ path: place.path }}
                found={place.from ?? place.found}
                heading="h5"
                onClose={onClose}
              />
            )}
          >
            Show text{' '}
            <span className="visually-hidden">
              of place {index + 1} of {id}
            </span>
          </Toggle>
        </>
      )}
    </>
  ));
  if (left > 0) items.push(<>and {formatNumber(left)} more</>);
  return (
    <>
      {indicator && (
        <div>
          <dt>Why it matters</dt>
          <dd>{indicator.why}</dd>
        </div>
      )}
      <div>
        <dt>Where</dt>
        <dd>
          {note && <p>{note}</p>}
          {link && <p>{linkTexts[link]}</p>}
          {unreached && (
            <p>
              Nothing that a loader or server starts leads to this code, as far as the calls could
              be followed. It counts one step less for that.
            </p>
          )}
          {places.length < evidence.length && (
            <p>
              Found {count === 1 ? 'once' : `${formatNumber(count)} times`}
              {places.length > 0 ? ', also here:' : ', at a place listed above'}
            </p>
          )}
          <LongList items={items} summary={`Show where (${formatNumber(places.length)})`} />
        </dd>
      </div>
      {indicator && (
        <>
          <div>
            <dt>Common legitimate uses</dt>
            <dd>{indicator.legitimateUses}</dd>
          </div>
          <div>
            <dt>Sources (new tab)</dt>
            <dd>
              <SourceLinks sources={indicator.sources} withLabel={false} />
            </dd>
          </div>
        </>
      )}
    </>
  );
}

const linkTexts = {
  flow: 'What is read was followed through variables, fields and calls to where it leaves this code. The places are in this order; the address comes last, if there is one.',
  calls: 'The parts belong together: one method leads to all of them. The way is given for each.',
  place:
    'The parts are close to each other in the file. Whether one method leads to all of them could not be worked out.',
};

const isInTextFile = (place: Evidence) => place.kind === 'text' && !isInClass(place);

// classes may be renamed, methods still match; unused texts have no method
const isInClass = ({ path, method }: Evidence) => method !== null || /\.class\/?$/.test(path);
