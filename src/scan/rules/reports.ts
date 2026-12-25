import type { Source } from './indicator';
import {
  blurry,
  bombay,
  dupeMod,
  fractureiser,
  silentnet,
  solar,
  stargazers,
  weedhack,
  weedhackSample,
} from './catalogue/sources';

export interface Report {
  id: string;
  // as named in the report
  name: string;
  by: string;
  date: string;
  sources: readonly Source[];
}

/** where the texts and packages in published.ts are from */
export const reports: readonly Report[] = [
  {
    ...{ id: 'silentnet', name: 'SilentNet', by: 'SonicWall', date: '20 Nov 2026' },
    sources: [silentnet],
  },
  {
    ...{ id: 'weedhack', name: 'WeedHack', by: 'McAfee Labs', date: '2 Jun 2026' },
    sources: [weedhack],
  },
  {
    ...{ id: 'weedhack-loader', name: 'WeedHack', by: 'pog5', date: '6 Mar 2026' },
    sources: [
      {
        title: 'pog5: analysis of a WeedHack mod',
        url: 'https://github.com/pog5/weedhack-analysis',
      },
      dupeMod,
    ],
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
  },
  {
    ...{ id: 'stargazers', name: 'the Stargazers network', by: 'Check Point', date: '18 Jun 2025' },
    sources: [stargazers],
  },
  {
    ...{
      id: 'fractureiser',
      name: 'fractureiser',
      by: 'its investigation group',
      date: 'June 2023',
    },
    sources: [fractureiser],
  },
  {
    ...{ id: 'solar', name: 'Solar', by: 'Plattio', date: '31 Aug 2026' },
    sources: [solar],
  },
  {
    ...{ id: 'weedhack-old', name: 'WeedHack', by: '0xResetti', date: '22 Jan 2026' },
    sources: [weedhackSample],
  },
  {
    ...{ id: 'skyrage', name: 'Skyrage', by: 'pandaninjas', date: '7 Apr 2023' },
    sources: [
      {
        title: 'pandaninjas: a mod that loads Skyrage',
        url: 'https://gist.github.com/pandaninjas/5a6d1489238ab3e8a361662cd4d62ebc',
      },
    ],
  },
  {
    ...{ id: 'blurry', name: 'Blurry', by: 'MMPA', date: 'July 2023' },
    sources: [blurry],
  },
  {
    ...{ id: 'bombay', name: 'Bombay', by: 'jarscanner', date: '2026' },
    sources: [bombay],
  },
  {
    ...{ id: 'discordsteal', name: 'fake mods', by: 'Intego', date: '29 May 2026' },
    sources: [
      {
        title: 'Intego: stealer in mod files',
        url: 'https://www.intego.com/mac-security-blog/java-stealer-malware-mod-folder/',
      },
    ],
  },
];
