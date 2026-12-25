import type { Evidence } from '../../scan/findings';
import { describeReport } from '../../scan/rules/fileReports';
import { displayText } from './displayText';
import { methodName, shortMethod } from './methodName';
import { formatNumber } from './numbers';

const hidingTexts = {
  characters: 'hidden as single characters',
  base64: 'hidden with Base64',
  hex: 'hidden as hexadecimal numbers',
  invisible: 'interrupted by invisible characters',
  method: 'decrypted by a method of the file',
  pieces: 'put together from pieces',
};

export function Place({ place }: { place: Evidence }) {
  const { path, found, method, offset, hiding, from, field, rule, report, way } = place;
  return (
    <>
      {rule !== undefined && `${rule}: `}
      {found !== '' && (
        <>
          <code>{displayText(found)}</code>
          {hiding && ` (${hidingTexts[hiding]})`}
          <br />
        </>
      )}
      {from !== undefined && (
        <>
          decoded from <code>{displayText(from)}</code>
          <br />
        </>
      )}
      {field !== undefined && (
        <>
          read from the static field <code>{displayText(field)}</code>
          <br />
        </>
      )}
      {report !== undefined && (
        <>
          {describeReport(report)}
          <br />
        </>
      )}
      {path === '' ? 'about the whole file' : `in ${displayText(path)}`}
      {method !== null && `, method ${displayText(methodName(method))}`}
      {offset !== null && `, offset ${formatNumber(offset)}`}
      {way !== undefined && way.length > 1 && (
        <>
          <br />
          called through {way.map((step) => displayText(shortMethod(step))).join(' → ')}
        </>
      )}
    </>
  );
}
