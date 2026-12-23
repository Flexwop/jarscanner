import { site } from '../../../config';
import type { Evidence, Finding } from '../../../scan/findings';
import type { ScanResult } from '../../../scan/messages';
import { findIndicator } from '../../../scan/rules/catalogue';
import { displayText } from '../displayText';
import { describeResult } from '../headline';
import { formatNames } from '../formatNames';
import { describeVersions } from '../javaVersion';
import { count, formatNumber } from '../numbers';
import { problemTexts } from '../problemTexts';
import { severityNames } from '../severityNames';

export type FileFacts = Pick<File, 'name' | 'size'>;

const titleOf = ({ id }: Finding) => findIndicator(id)?.title ?? 'Unknown rule';
const ruleUrl = ({ id }: Finding) => `${site.url}/rules/#${encodeURIComponent(id)}`;

// hidden or reordering characters that JSON doesn't escape
const invisible = /[\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u007f-\u009f]/gu;

/** bump `schema` when a field changes its meaning or goes away */
export function jsonReport({ name, size }: FileFacts, result: ScanResult): string {
  const { hashes, descriptors, findings, problems, ...counts } = result;
  const { headline, note } = describeResult(result);
  const report = {
    ...{ schema: 1, scanner: site.url, headline, note },
    file: { name, size, ...hashes },
    ...{ counts, metadata: descriptors },
    // one by one, not grouped like on the page
    findings:
      findings?.map((finding) => ({
        ...{ ...finding, title: titleOf(finding), about: ruleUrl(finding) },
      })) ?? null,
    problems: problems.map((problem) => ({
      ...{ ...problem, code: problemTexts[problem.kind].code },
    })),
  };
  return `${JSON.stringify(report, null, 2).replace(invisible, displayText)}\n`;
}

const maxPlaces = 5;

/** everything from the file goes into code spans */
export function markdownReport({ name, size }: FileFacts, result: ScanResult): string {
  const { hashes, descriptors, findings, problems, classes, versions } = result;
  const { headline, note } = describeResult(result);
  const mods = descriptors.flatMap((descriptor) => descriptor.mods);
  const types = [...new Set(descriptors.map(({ format }) => formatNames[format]))];
  const lines = [
    ...['# Jar scanner report', '', `**${headline}** ${note}`, ''],
    `- File: ${code(name)}, ${count(size, 'byte')}`,
    ...(hashes ? [`- SHA-256: ${code(hashes.sha256)}`] : []),
    `- Type: ${types.join(', ') || 'no metadata of a mod, plugin or modpack'}`,
    ...mods
      .slice(0, maxPlaces)
      .map((mod) => `- Says it is: ${code(mod.name ?? mod.id ?? '')} ${code(mod.version ?? '')}`),
    `- Classes: ${formatNumber(classes)}, compiled for ${describeVersions(versions)}`,
    `- Made with ${site.url}`,
    '',
  ];
  if (findings) {
    lines.push('## Findings', '');
    if (findings.length === 0) lines.push('No rule matched.', '');
    for (const finding of findings) lines.push(...describeFinding(finding), '');
  }
  if (problems.length > 0) {
    lines.push('## Problems reading the file', '');
    for (const { kind, count: times } of problems) {
      lines.push(`- ${problemTexts[kind].code}: ${problemTexts[kind].text(times)}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function describeFinding(finding: Finding): string[] {
  const { id, severity, evidence, unreached } = finding;
  const places = evidence.slice(0, maxPlaces);
  const left = Math.max(finding.count, evidence.length) - places.length;
  return [
    `### ${severityNames[severity]}: ${titleOf(finding)} ([${displayText(id)}](${ruleUrl(finding)}))`,
    '',
    ...(unreached ? ['Nothing that a loader or server starts leads to this code.', ''] : []),
    ...places.map((place) => `- ${describePlace(place)}`),
    ...(left > 0 ? [`- and ${formatNumber(left)} more`] : []),
  ];
}

function describePlace({ found, path, method, offset, rule }: Evidence): string {
  const where = path === '' ? 'about the whole file' : `in ${code(path)}`;
  return [
    rule === undefined ? '' : `${displayText(rule)}: `,
    found === '' ? '' : `${code(found)} `,
    where,
    method === null ? '' : `, method ${code(method)}`,
    offset === null ? '' : `, offset ${formatNumber(offset)}`,
  ].join('');
}

// fence longer than any run of backticks in the text
// https://spec.commonmark.org/0.31.2/#code-spans
function code(text: string): string {
  if (text === '') return '';
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map(([ticks]) => ticks.length));
  const fence = '`'.repeat(longest + 1);
  const shown = displayText(text);
  return longest > 0 ? `${fence} ${shown} ${fence}` : `${fence}${shown}${fence}`;
}

export function reportName(name: string, ending: 'json' | 'md'): string {
  const base = name
    .replace(/\.(?:jar|zip|mrpack)$/i, '')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 100);
  return `${base || 'file'}-report.${ending}`;
}
