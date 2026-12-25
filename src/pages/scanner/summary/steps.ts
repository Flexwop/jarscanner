import type { Finding } from '../../../scan/findings';

export type StepKey =
  | 'offline'
  | 'microsoft'
  | 'discord'
  | 'browser'
  | 'cards'
  | 'wallets'
  | 'programs'
  | 'wifi'
  | 'ssh'
  | 'vpn'
  | 'autostart'
  | 'launcher'
  | 'accounts'
  | 'tools'
  | 'backup'
  | 'defender'
  | 'jars'
  | 'scan';

interface Step {
  key: StepKey;
  // rules whose finding makes this step matter
  rules: readonly string[];
  text: string;
}

const first =
  'Disconnect this computer from the internet, and do the next steps on another device, such as your phone.';

// in the order they should be done
const steps: readonly Step[] = [
  {
    key: 'microsoft',
    rules: ['CRED-001', 'CRED-002', 'CRED-008', 'CRED-013'],
    text: 'Microsoft account: change the password and use “Sign out everywhere”. Minecraft signs in with it, and a stolen token stays valid until then.',
  },
  {
    key: 'discord',
    rules: ['CRED-003'],
    text: 'Discord: change the password, which also ends the old sign-ins. Check the authorised apps and the two-factor settings.',
  },
  {
    key: 'browser',
    rules: ['CRED-004', 'CRED-009', 'CRED-013', 'CRED-014'],
    text: 'Passwords saved in the browser: change each of them, starting with your email. Sign out of all sessions where a site offers it, because copied cookies work without the password.',
  },
  {
    key: 'cards',
    rules: ['CRED-004', 'CRED-009'],
    text: 'Cards saved in the browser: check your statements and ask your bank to block a card if something is wrong.',
  },
  {
    key: 'wallets',
    rules: ['CRED-005', 'CRED-014'],
    text: 'Crypto wallets: make a new wallet with a new recovery phrase on another device and move your funds there. A new password is not enough.',
  },
  {
    key: 'programs',
    rules: ['CRED-006'],
    text: 'Steam, Telegram, Roblox, FTP and mail programs: change the passwords and end the other sessions. Make new stream keys if you use OBS.',
  },
  { key: 'wifi', rules: ['CRED-010'], text: 'Wi-Fi: change the password of your network.' },
  {
    key: 'ssh',
    rules: ['CRED-011', 'PERSIST-008'],
    text: 'SSH: make new keys, and remove the old ones and unknown ones from every server.',
  },
  { key: 'vpn', rules: ['CRED-012'], text: 'VPN: change the password of the VPN account.' },
  {
    key: 'autostart',
    rules: [
      'PERSIST-001',
      'PERSIST-002',
      'PERSIST-003',
      'PERSIST-004',
      'PERSIST-005',
      'PERSIST-010',
    ],
    text: 'Programs that start by themselves: check the autostart, the services and the scheduled tasks for entries you do not know. For Discord, uninstall it and install it again.',
  },
  {
    key: 'launcher',
    rules: ['PERSIST-006'],
    text: 'Launcher: remove Java arguments that you did not set.',
  },
  {
    key: 'accounts',
    rules: ['PERSIST-007'],
    text: 'Windows: look for accounts you did not make, and switch off Remote Desktop. On a Linux server, check the group sudo too.',
  },
  {
    key: 'tools',
    rules: ['DEF-009'],
    text: 'Blocked tools: if the task manager or the registry editor does not start, the block is still there. Let somebody who knows Windows remove it, or install the system again.',
  },
  {
    key: 'backup',
    rules: ['EXEC-010'],
    text: 'Files: if some are missing, stop using this disk and restore them from a backup on another device.',
  },
  {
    key: 'defender',
    rules: ['DEF-001'],
    text: 'Windows Security: remove exclusions you did not add and switch the protection on again.',
  },
  {
    key: 'jars',
    rules: ['FILE-004', 'PERSIST-006', 'LOAD-008', 'OBF-007', 'OBF-008'],
    text: 'Other jars: code like this can change them. Delete your mods and plugins and download them again from the official pages.',
  },
];

const last =
  'Then run a full virus scan on this computer. If you keep finding signs, installing the system again is the surest way.';

/** What to do after the file was run, or nothing for Low and Info. */
export function stepsFor(findings: readonly Finding[]): { key: StepKey; text: string }[] {
  const worst = findings[0]?.severity;
  if (worst !== 'high' && worst !== 'medium') return [];
  const found = new Set(findings.map(({ id }) => id));
  const matching = steps.filter(({ rules }) => rules.some((id) => found.has(id)));
  return [
    { key: 'offline', text: first },
    ...matching.map(({ key, text }) => ({ key, text })),
    { key: 'scan', text: last },
  ];
}
