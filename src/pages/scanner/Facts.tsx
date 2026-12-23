import type { ScanResult } from '../../scan/messages';
import { displayText } from './displayText';
import { formatNames } from './formatNames';
import { describeVersions } from './javaVersion';
import { count, formatBytes, formatNumber } from './numbers';
import styles from './Result.module.css';

export function Facts({ file, result }: { file: File; result: ScanResult }) {
  const {
    descriptors,
    entries,
    nestedArchives,
    nestedEntries,
    classes,
    previewClasses,
    declaredArchives,
  } = result;
  const types = distinct(descriptors.map(({ format }) => formatNames[format]));
  const mods = descriptors.flatMap((descriptor) => descriptor.mods);
  const ids = distinct(mods.map((mod) => mod.id));

  const rows: [name: string, value: string][] = [
    ['File', displayText(file.name)],
    [
      'Size',
      formatBytes(file.size) + (file.size >= 1024 ? ` (${formatNumber(file.size)} bytes)` : ''),
    ],
    ['Type', types || 'No mod or plugin metadata found'],
  ];
  if (mods.length > 0) {
    rows.push(['Name', distinct(mods.map((mod) => mod.name)) || 'Not declared']);
    // plugins only have a name
    if (ids) rows.push(['Id', ids]);
    rows.push(
      ['Version', distinct(mods.map((mod) => mod.version)) || 'Not declared'],
      ['Authors', distinct(mods.flatMap((mod) => mod.authors)) || 'Not declared'],
    );
  }
  rows.push(
    [
      'Entries',
      formatNumber(entries) +
        (nestedArchives > 0
          ? `, and ${formatNumber(nestedEntries)} more in ${count(nestedArchives, 'archive')} inside it (${formatNumber(declaredArchives)} named in the metadata)`
          : ''),
    ],
    [
      'Classes',
      formatNumber(classes) +
        (previewClasses > 0 ? `, ${formatNumber(previewClasses)} using Java preview features` : ''),
    ],
    ['Compiled for', describeVersions(result.versions)],
  );

  return (
    <table className={styles.facts}>
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const maxValues = 10;

export function distinct(values: (string | null)[]): string {
  const known = [...new Set(values.filter((value) => value !== null))];
  const more = known.length - maxValues;
  const shown = known.slice(0, maxValues).map(displayText).join(', ');
  return more > 0 ? `${shown} and ${formatNumber(more)} more` : shown;
}
