import { severities } from '../../../scan/findings';
import { displayText } from '../displayText';
import { severityNames } from '../severityNames';
import type { ListedFile } from './manyScan';
import { worstNames } from './worstNames';

export function overviewCsv(files: readonly ListedFile[]): string {
  const rows = files.map(({ file, folder, state }) => {
    const start = [folder + file.name, String(file.size)];
    if (state.status !== 'done') {
      return [...start, state.status === 'failed' ? worstNames.unread : 'Not scanned'];
    }
    const { worst, counts, types, name, sha256, isIncomplete } = state.overview;
    return [
      ...[...start, worstNames[worst], ...severities.map((severity) => String(counts[severity]))],
      ...[isIncomplete ? 'no' : 'yes', types, name, sha256 ?? ''],
    ];
  });
  const head = [
    ...['File', 'Bytes', 'Highest finding', ...severities.map((name) => severityNames[name])],
    ...['Read completely', 'Type', 'Says it is', 'SHA-256'],
  ];
  // RFC 4180
  return [head, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

// file names are untrusted and spreadsheets run formulas
// https://owasp.org/www-community/attacks/CSV_Injection
function cell(text: string): string {
  const shown = displayText(text);
  const plain = /^\s*[=+\-@]/.test(shown) ? `'${shown}` : shown;
  return /[",]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain;
}
