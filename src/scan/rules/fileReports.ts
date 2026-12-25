import {
  darkAtlas,
  grimClient,
  jrat,
  microStealer,
  sayler,
  strrat,
  xarid,
} from './catalogue/sources';
import { reports, type Report } from './reports';

/** reports that knownFiles.ts only has hashes from */
export const fileReports: readonly Report[] = [
  {
    ...{ id: 'solar-files', name: 'Solar', by: 'crashdemons', date: '2026' },
    sources: [
      {
        title: 'crashdemons: static analysis of Solar',
        url: 'https://github.com/crashdemons/solar-loader-malware-analysis',
      },
    ],
  },
  {
    ...{ id: 'weedhack-polyswarm', name: 'WeedHack', by: 'PolySwarm', date: '8 Jun 2026' },
    sources: [
      {
        title: 'PolySwarm: inside the WeedHack ecosystem',
        url: 'https://blog.polyswarm.io/from-minecraft-mods-to-malware-as-a-service-inside-the-weedhack-ecosystem',
      },
    ],
  },
  {
    ...{ id: 'weedhack-darkatlas', name: 'WeedHack', by: 'Dark Atlas', date: '24 Jun 2026' },
    sources: [darkAtlas],
  },
  {
    ...{ id: 'silentnet-mod', name: 'SilentNet', by: 'jarscanner', date: '2026' },
    sources: [
      {
        title: 'jarscanner: analysis of SilentNet',
        url: 'https://jarscanner.github.io/silentnet.html',
      },
    ],
  },
  {
    ...{ id: 'silentnet-grim', name: 'SilentNet', by: 'Broshan1337', date: 'November 2026' },
    sources: [grimClient],
  },
  {
    ...{ id: 'akemi', name: 'Akemi', by: 'VMRay', date: '21 May 2025' },
    sources: [
      {
        title: 'VMRay: Akemi',
        url: 'https://www.vmray.com/new-malware-akemi-sample-uses-trailing-slash-in-class-filenames-to-thwart-static-analysis-and-unzipping/',
      },
    ],
  },
  {
    ...{
      id: 'fractureiser-bitdefender',
      name: 'fractureiser',
      by: 'Bitdefender',
      date: '8 Jun 2023',
    },
    sources: [
      {
        title: 'Bitdefender: mods and plugins with fractureiser',
        url: 'https://www.bitdefender.com/en-us/blog/labs/infected-minecraft-mods-lead-to-multi-stage-multi-platform-infostealer-malware',
      },
    ],
  },
  {
    ...{ id: 'fractureiser-client', name: 'fractureiser', by: 'Nia', date: '7 Jun 2023' },
    sources: [
      { title: 'Nia: notes on client.jar', url: 'https://hackmd.io/5gqXVri5S4ewZcGaCbsJdQ' },
    ],
  },
  {
    ...{ id: 'jrat', name: 'JRat', by: 'jarscanner', date: '2026' },
    sources: [jrat],
  },
  {
    ...{ id: 'xarid', name: 'Xarid', by: 'jarscanner', date: '2026' },
    sources: [xarid],
  },
  {
    ...{ id: 'microstealer', name: 'MicroStealer', by: 'ANY.RUN', date: '12 Mar 2026' },
    sources: [microStealer],
  },
  {
    ...{ id: 'strrat', name: 'STRRAT', by: 'G DATA', date: '16 Jun 2020' },
    sources: [strrat],
  },
  {
    ...{ id: 'strrat-2', name: 'STRRAT', by: 'SecurityScorecard', date: 'January 2024' },
    sources: [
      {
        title: 'SecurityScorecard: case study of STRRAT',
        url: 'https://securityscorecard.com/wp-content/uploads/2024/01/How-to-Analyze-Java-Malware-%E2%80%93-A-Case-Study-of-STRRAT.pdf',
      },
    ],
  },
  {
    ...{ id: 'sayler', name: 'Sayler', by: 'Cyble', date: '2 Nov 2023' },
    sources: [sayler],
  },
  {
    ...{ id: 'rude', name: 'Rude', by: 'Cyble', date: '20 Nov 2023' },
    sources: [
      {
        title: 'Cyble: Rude Stealer',
        url: 'https://cyble.com/blog/new-java-based-rude-stealer-abuses-directx-diagnostic-tool/',
      },
    ],
  },
];

export const findReportById = (id: string): Report | undefined =>
  [...reports, ...fileReports].find((report) => report.id === id);

export function describeReport(id: string): string {
  const report = findReportById(id);
  if (!report) return 'published in a report this page does not know';
  return `published for ${report.name} by ${report.by}, ${report.date}`;
}
