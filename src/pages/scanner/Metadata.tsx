import type { DeclaredMod, Descriptor } from '../../scan/metadata/descriptor';
import { displayText } from './displayText';
import { formatNames } from './formatNames';
import { LongList } from './LongList';
import styles from './Result.module.css';

export function Metadata({ descriptors }: { descriptors: Descriptor[] }) {
  // with a single mod, name and version are already in the facts
  const several = descriptors.flatMap((descriptor) => descriptor.mods).length > 1;
  return (
    <>
      <p>
        This is what the file says about itself. Anyone can write any name, version or author into
        it.
      </p>
      {descriptors.map(({ format, path, mods, error, shortened }, index) => (
        <div key={index} className={styles.descriptor}>
          <h4>
            {formatNames[format]}: <code>{displayText(path)}</code>
          </h4>
          {error !== null && (
            <p className={mods.length > 0 ? 'warning' : 'error'}>
              {mods.length > 0 ? 'Warning: Not all of it was read.' : 'Error: It was not read.'}{' '}
              {displayText(error)}
            </p>
          )}
          {mods.map((mod, i) => (
            <Declared key={i} mod={mod} withIdentity={several} />
          ))}
          {shortened && <p className="hint">Long texts and lists were cut.</p>}
        </div>
      ))}
    </>
  );
}

function Declared({ mod, withIdentity }: { mod: DeclaredMod; withIdentity: boolean }) {
  const { entrypoints, dependencies } = mod;
  const identity: [name: string, value: string | null][] = [
    ['Name', mod.name],
    ['Id', mod.id],
    ['Version', mod.version],
    ['Authors', mod.authors.join(', ') || null],
  ];
  const rows = [...(withIdentity ? identity : []), ['Description', mod.description] as const];
  const known = rows.filter(([, value]) => value !== null);
  if (known.length + entrypoints.length + dependencies.length === 0) {
    return <p>Nothing else is declared.</p>;
  }
  return (
    <table className={styles.facts}>
      <tbody>
        {known.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td className={styles.text}>{displayLines(value ?? '')}</td>
          </tr>
        ))}
        {entrypoints.length > 0 && (
          <tr>
            <th scope="row">Entry points</th>
            <td>
              <LongList
                summary={`Show all ${entrypoints.length}`}
                items={entrypoints.map(({ kind, target }) => (
                  <>
                    {displayText(kind)}: <code>{displayText(target)}</code>
                  </>
                ))}
              />
            </td>
          </tr>
        )}
        {dependencies.length > 0 && (
          <tr>
            <th scope="row">Dependencies</th>
            <td>
              <LongList
                summary={`Show all ${dependencies.length}`}
                items={dependencies.map(({ relation, id, versions }) => (
                  <>
                    {displayText(relation)}: <code>{displayText(id)}</code>
                    {versions !== null && ` ${displayText(versions)}`}
                  </>
                ))}
              />
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function displayLines(text: string): string {
  return text.split(/\r?\n/).map(displayText).join('\n');
}
