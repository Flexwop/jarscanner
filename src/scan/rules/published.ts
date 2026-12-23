import type { Source } from './indicator';
import { fractureiser, silentnet, stargazers, weedhack } from './catalogue/sources';
import type { Match } from './match';

interface Report {
  id: string;
  // as named in the report
  name: string;
  by: string;
  date: string;
  sources: readonly Source[];
  // Not known from anywhere else. Written with [.], so there's no working address here or on the
  // page.
  texts: readonly string[];
  // with a slash at the end
  packages?: readonly string[];
}

/**
 * Read on 22 Dec 2026, each found in the report itself. These get outdated, so no other rule may
 * depend on them.
 */
export const reports: readonly Report[] = [
  {
    ...{ id: 'silentnet', name: 'SilentNet', by: 'SonicWall', date: '20 Nov 2026' },
    sources: [silentnet],
    texts: [
      '0x9c0a507300fd902787bb193d80fca5ce6e1bff9a',
      'thisisafalsepositive[.]st',
      '/shard/prefireMc',
      '/shard/submitMinecraftLog',
      'NtProfileIndex',
    ],
  },
  {
    ...{ id: 'weedhack', name: 'WeedHack', by: 'McAfee Labs', date: '2 Jun 2026' },
    sources: [weedhack],
    texts: [
      '0x1280a841Fbc1F883365d3C83122260E0b2995B74',
      'whpayment[.]ru',
      'weedhack[.]to',
      'whtempdomain[.]com',
      'JavaSecurityUpdater',
      'JMonitoringTask',
    ],
  },
  {
    ...{ id: 'weedhack-loader', name: 'WeedHack', by: 'pog5', date: '6 Mar 2026' },
    sources: [
      {
        title: 'pog5: analysis of a WeedHack mod',
        url: 'https://github.com/pog5/weedhack-analysis',
      },
      {
        title: 'thereallo: that Minecraft dupe mod (2026)',
        url: 'https://thereallo.dev/blog/this-minecraft-dupe-mod-is-a-rat',
      },
    ],
    texts: ['whnewreceive[.]ru', 'whreceive[.]ru'],
    packages: ['dev/majanito/'],
  },
  {
    ...{
      id: 'skyblockaddons',
      name: 'a changed copy of SkyBlockAddons',
      by: 'Kagias',
      date: '2026',
    },
    sources: [
      {
        title: 'Kagias: analysis of a changed SkyBlockAddons',
        url: 'https://github.com/Kagias/skyblockaddons-trojan-analysis',
      },
    ],
    texts: ['0x9044f5762e43b23ba91d124b51a045f1b51da652', 'systemnotifier[.]st'],
  },
  {
    ...{ id: 'stargazers', name: 'the Stargazers network', by: 'Check Point', date: '18 Jun 2025' },
    sources: [stargazers],
    texts: ['147.45.79[.]104', '185.95.159[.]125', 'pastebin[.]com/raw/xCa3vSiP'],
    packages: ['me/baikal/club/'],
  },
  {
    ...{
      id: 'fractureiser',
      name: 'fractureiser',
      by: 'its investigation group',
      date: 'June 2023',
    },
    sources: [fractureiser],
    texts: [
      '85.217.144[.]130',
      '107.189.3[.]101',
      'files-8ie.pages[.]dev',
      'libWebGL64.jar',
      'MicrosoftEdgeUpdateTaskMachineVM',
    ],
    packages: ['dev/neko/'],
  },
];

const reportOf = new Map(
  reports.flatMap(({ id, texts }) =>
    texts.map((text) => [text.replaceAll('[.]', '.').toLowerCase(), id]),
  ),
);

/** one pattern, it runs on every text */
export const publishedText = new RegExp(
  `(?<![\\w-])(?:${[...reportOf.keys()].map((text) => text.replace(/[.]/g, '\\.')).join('|')})(?![\\w-])`,
  'i',
);

export function findReport(value: string): { id: string; at: number } | null {
  const match = publishedText.exec(value);
  const id = match && reportOf.get(match[0].toLowerCase());
  return id ? { id, at: match.index } : null;
}

export function matchPublishedClass(path: string, className: string): Match[] {
  const report = reports.find(({ packages }) =>
    packages?.some((name) => className.startsWith(name)),
  );
  if (!report) return [];
  return [
    {
      ...{ id: 'IOC-001', severity: 'high' },
      evidence: {
        ...{ path, kind: 'file', found: 'the package of this class', method: null, offset: null },
        ...{ hiding: null, report: report.id },
      },
    },
  ];
}

export function describeReport(id: string): string {
  const report = reports.find((known) => known.id === id);
  if (!report) return 'published in a report this page does not know';
  return `published for ${report.name} by ${report.by}, ${report.date}`;
}
