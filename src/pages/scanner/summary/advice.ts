import type { Severity } from '../../../scan/findings';
import type { Source } from '../../../scan/rules/indicator';

export interface Advice {
  // must not read as an all-clear on its own
  lead: string | null;
  text: string;
  sources: readonly Source[];
}

// read on 22 Dec 2026
const afterRunning: readonly Source[] = [
  {
    title: 'fractureiser guide for players: passwords from a separate device',
    url: 'https://github.com/fractureiser-investigation/fractureiser/blob/main/docs/users.md',
  },
  {
    title: 'Microsoft: sign out everywhere',
    url: 'https://support.microsoft.com/en-us/account-billing/how-to-sign-out-of-your-microsoft-account-everywhere-58da4a74-a719-43a6-9dd0-74a7e613229f',
  },
  {
    title: 'Discord: what to do about a hacked account',
    url: 'https://support.discord.com/hc/en-us/articles/24160905919511-My-Discord-Account-was-Hacked-or-Compromised',
  },
  {
    title: 'Microsoft: scan options of Windows',
    url: 'https://support.microsoft.com/en-us/windows/security/threat-malware-protection/virus-and-threat-protection-in-the-windows-security-app',
  },
];

const steps =
  'change your passwords from another device, first those of your email and Discord. Then sign out of your Microsoft account everywhere, because Minecraft uses it, and run a full virus scan on this computer.';
const origin =
  'What counts is where the file comes from. Get it from the official page of the project, and compare its SHA-256 if the author has published one. Do not run a file that somebody you do not know has sent you.';

const ordinary: Advice = {
  lead: null,
  text: `These findings alone are no reason to avoid the file. They do not show that it is fine either. ${origin}`,
  sources: [],
};

const bySeverity: Record<Severity | 'none', Advice> = {
  high: {
    lead: 'Do not run this file.',
    text: `A finding is no proof, but it is not worth the risk. If you want the mod or plugin, get it from the official page of the project. If you have already run this file, ${steps}`,
    sources: afterRunning,
  },
  medium: {
    lead: 'Do not run this file before you know why it can do this.',
    text: `Look on the official page of the project or ask the author, and get the file there if this one is from somewhere else. If you have already run it and find no good reason, ${steps}`,
    sources: afterRunning,
  },
  low: ordinary,
  info: ordinary,
  none: { lead: 'No match does not mean that the file is fine.', text: origin, sources: [] },
};

const unread: Advice = {
  lead: 'Nothing was checked, so treat the file as unknown.',
  text: 'Get it again from the official page of the project and scan the new copy.',
  sources: [],
};

export const adviceFor = (worst: Severity | null): Advice => bySeverity[worst ?? 'none'];
export const adviceForUnread = unread;
