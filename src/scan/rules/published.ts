import type { Match } from './match';

interface Published {
  // of the report in reports.ts, which only the pages need
  id: string;
  // Not known from anywhere else. Written with [.], so there's no working address here or on the
  // page.
  texts: readonly string[];
  // with a slash at the end
  packages?: readonly string[];
}

/**
 * Read from 22 to 26 Dec 2026, each found in the report itself. These get outdated, so no other rule
 * may depend on them.
 */
export const published: readonly Published[] = [
  {
    id: 'silentnet',
    texts: [
      '0x9c0a507300fd902787bb193d80fca5ce6e1bff9a',
      'thisisafalsepositive[.]st',
      '/shard/prefireMc',
      '/shard/submitMinecraftLog',
      'NtProfileIndex',
    ],
  },
  {
    id: 'weedhack',
    texts: [
      '0x1280a841Fbc1F883365d3C83122260E0b2995B74',
      'whpayment[.]ru',
      'weedhack[.]to',
      'whtempdomain[.]com',
      'JavaSecurityUpdater',
      'JMonitoringTask',
      'fabric.api.json',
    ],
  },
  {
    id: 'weedhack-loader',
    texts: ['whnewreceive[.]ru', 'whreceive[.]ru'],
    packages: ['dev/majanito/'],
  },
  {
    id: 'skyblockaddons',
    texts: ['0x9044f5762e43b23ba91d124b51a045f1b51da652', 'systemnotifier[.]st'],
  },
  {
    id: 'stargazers',
    texts: ['147.45.79[.]104', '185.95.159[.]125', 'pastebin[.]com/raw/xCa3vSiP'],
    packages: ['me/baikal/club/'],
  },
  {
    id: 'fractureiser',
    texts: [
      '85.217.144[.]130',
      '107.189.3[.]101',
      'files-8ie.pages[.]dev',
      'libWebGL64.jar',
      'MicrosoftEdgeUpdateTaskMachineVM',
    ],
    packages: ['dev/neko/'],
  },
  { id: 'solar', texts: ['s0lar[.]net', 'p.AsyncTimings'], packages: ['net/s0lar/'] },
  {
    id: 'weedhack-old',
    texts: ['receiver[.]cy', 'weedhack[.]cy', 'initializeWeedhack'],
    packages: ['me/mclauncher/'],
  },
  { id: 'skyrage', texts: ['skyrage[.]de', 'kernel-certs-debug4917.log'] },
  { id: 'blurry', texts: ['fluyd[.]dev'] },
  { id: 'bombay', texts: ['tools[.]lumma[.]cy', 'irm[.]st'] },
  {
    id: 'fake-xeno',
    texts: ['solthere[.]net', '/justacoolkat10', 'SquirrelInteractive.bin'],
  },
  { id: 'elria', texts: ['40.76.119[.]174'] },
  { id: 'irahook', texts: ['el.turko[.]eth'], packages: ['izini_birakir_arkasinda_geceler/'] },
  {
    id: 'nerat',
    texts: ['v.nginx[.]at', 'NeRATRespawn', 'javaupd.dat'],
    packages: ['io/netty/util/hvnc/'],
  },
  { id: 'jbootstrap', texts: ['g-88741[.]com'], packages: ['dev/jbootstrap/payload/'] },
  { id: 'quimarat', texts: ['QuimaRAT20', '45.63.24[.]218'] },
  { id: 'crowcontrol', texts: ['manage.gleeze[.]com', 'CrowControlAgent'] },
  { id: 'spark', texts: ['sugarsmp[.]com'], packages: ['org/spark/service/system/'] },
  { id: 'strrat-texts', texts: ['jbfrost[.]live', 'wshsoft[.]company'], packages: ['strpayload/'] },
  { id: 'sayler-texts', texts: ['browser_accs.txt'], packages: ['pl/sayler/'] },
  { id: 'xarid-texts', texts: ['my-xarid[.]com'] },
  {
    id: 'thicc',
    texts: ['com.thiccindustries'],
    packages: ['org/bukkit/debugger/', 'com/thiccindustries/debugger/'],
  },
  { id: 'discordsteal', texts: ['paste-pgpj[.]onrender[.]com'] },
];

const reportOf = new Map(
  published.flatMap(({ id, texts }) =>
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
  const report = published.find(({ packages }) =>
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
