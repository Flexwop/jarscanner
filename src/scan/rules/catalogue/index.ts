import type { Indicator } from '../indicator';
import { archiveIndicators } from './archive';
import { codeIndicators } from './code';
import { combinedIndicators } from './combined';
import { dataIndicators } from './data';
import { fileIndicators } from './files';
import { minecraftIndicators, packIndicators } from './minecraft';
import { networkIndicators } from './network';
import { accountTechniques } from './techniquesAccounts';
import {
  chainTechniques,
  codeTechniques,
  fileTechniques,
  serverTechniques,
} from './techniquesCode';
import { networkTechniques } from './techniquesNetwork';
import { systemTechniques } from './techniquesSystem';

const groups = [
  {
    slug: 'combinations',
    title: 'Combinations',
    about:
      'Things that only mean something together: reading your sign-in and sending it, downloading code and running it, or stopping when someone is watching.',
    indicators: [...combinedIndicators, ...chainTechniques],
  },
  {
    slug: 'game',
    title: 'In the game and on the server',
    about:
      'Commands sent in your name to a certain player, and ways into a server that only the author knows.',
    indicators: [...minecraftIndicators, ...serverTechniques],
  },
  {
    slug: 'code',
    title: 'Programs, loaded code and hidden text',
    about:
      'Starting other programs, loading classes that are not in the file, native code and hidden text.',
    indicators: [...codeIndicators, ...codeTechniques],
  },
  {
    slug: 'network',
    title: 'Network',
    about:
      'Fixed webhooks and bots, paste sites, bare IP addresses, file hosts, and connections that do not check who is at the other end.',
    indicators: [...networkIndicators, ...networkTechniques],
  },
  {
    slug: 'accounts',
    title: 'Accounts, autostart and protection',
    about:
      'The token of the game, passwords and wallets, the clipboard, keyboard, screen and camera, starting with the computer, and switching off its protection.',
    indicators: [...dataIndicators, ...accountTechniques, ...systemTechniques],
  },
  {
    slug: 'modpacks',
    title: 'Modpacks',
    about: 'Where a pack downloads its mods from, where it puts them, and what it starts.',
    indicators: packIndicators,
  },
  {
    slug: 'files',
    title: 'Files and metadata',
    about:
      'Programs and scripts inside the jar, files that are not what their name says, and what the mod declares about itself.',
    indicators: [...fileIndicators, ...fileTechniques],
  },
  {
    slug: 'archive',
    title: 'The archive itself',
    about:
      'Entries that some programs see and others do not, jars inside the jar that nothing names, and files that were changed after signing.',
    indicators: archiveIndicators,
  },
] as const;

export type RuleId = (typeof groups)[number]['indicators'][number]['id'];

/** same order as on the rules page */
export const indicatorGroups: readonly IndicatorGroup[] = groups;

export interface IndicatorGroup {
  slug: string;
  title: string;
  about: string;
  indicators: readonly Indicator[];
}

const byId = new Map(
  indicatorGroups
    .flatMap(({ indicators }) => indicators)
    .map((indicator) => [indicator.id, indicator]),
);

export const findIndicator = (id: string): Indicator | undefined => byId.get(id);

const newest = [...byId.values()].reduce(
  (date, { added = '' }) => (added > date ? added : date),
  '',
);

/** part of the latest update */
export const isNewRule = ({ added }: Indicator): boolean => added !== undefined && added === newest;
