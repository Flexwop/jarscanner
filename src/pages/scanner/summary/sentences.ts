import type { Evidence, Severity } from '../../../scan/findings';
import type { RuleId } from '../../../scan/rules/catalogue';
import type { Entry } from '../entries';

export type Part = string | { code: string };

// can: continues "The code in this file can ..."
// is: a full sentence
// null: nothing useful for someone who doesn't know Java
type Phrase = { can: Part[] } | { is: Part[] } | null;
type Template = (entry: Entry) => Phrase;

const can =
  (...parts: Part[]): Template =>
  () => ({ can: parts });
const is =
  (...parts: Part[]): Template =>
  () => ({ is: parts });
const nothing: Template = () => null;

const isSerious = (severity: Severity) => severity === 'high' || severity === 'medium';
const ifSerious =
  (template: Template): Template =>
  (entry) =>
    isSerious(entry.main.severity) ? template(entry) : null;

const maxCode = 80;
const code = (text: string): Part => {
  // placeholder of a string concatenation
  const known = text.replace(/\p{Cc}+$/u, '');
  return { code: known.length > maxCode ? `${known.slice(0, maxCode)}…` : known };
};

const placesOf = ({ main, related }: Entry): Evidence[] => [
  ...main.evidence,
  ...related.flatMap(({ id, evidence }) => evidence.map((place) => ({ rule: id, ...place }))),
];
const rulesOf = (entry: Entry) =>
  new Set([
    entry.main.id,
    ...entry.related.map(({ id }) => id),
    ...entry.main.evidence.map(({ rule }) => rule),
  ]);

const addressRules = ['NET-005', 'NET-006', 'NET-009', 'NET-013'];
const chain = 'an address that it looks up on a blockchain';
// without a scheme only at the start, elsewhere it may be part of a word
const address =
  /[a-z]{2,5}:\/\/[^\s"'<>]+|^[\w-]{1,63}(?:\.[\w-]{1,63})+(?::\d{1,5})?(?:\/[^\s"'<>]*)?/i;

function addressOf(entry: Entry): Part | null {
  const isKnown = addressRules.includes(entry.main.id);
  const place = placesOf(entry).find(({ rule }) => isKnown || addressRules.includes(rule ?? ''));
  const found = place && address.exec(place.found)?.[0];
  if (found) return code(found);
  return rulesOf(entry).has('NET-008') ? chain : null;
}

// may be unrelated, so the sentence can't say what it's for
function nearbyAddressOf(entry: Entry): Part[] {
  const place = placesOf(entry).find(({ found }) => /^https?:\/\/[^/]/i.test(found));
  const found = place && address.exec(place.found)?.[0];
  return found ? ['; the address ', code(found), ' is in the same part of the code'] : [];
}

const textOf = ({ main: { evidence } }: Entry): Part => code(evidence[0]?.found ?? '');
const pathOf = ({ main: { evidence } }: Entry): Part => code(evidence[0]?.path ?? '');

const storages: readonly (readonly [RuleId, string])[] = [
  ['CRED-001', 'the sign-in token of the running game'],
  ['CRED-002', 'the account files of Minecraft launchers'],
  ['CRED-003', 'the sign-in of the Discord app'],
  ['CRED-004', 'passwords or cookies saved in web browsers'],
  ['CRED-005', 'the files of cryptocurrency wallets'],
  ['CRED-006', 'the account files of other programs'],
];

export function listed(items: readonly Part[][]): Part[] {
  return items.flatMap((item, index) => {
    if (index === 0) return item;
    return [index === items.length - 1 ? ' and ' : ', ', ...item];
  });
}

const storagesOf = (entry: Entry): Part[] => {
  const rules = rulesOf(entry);
  return listed(storages.flatMap(([id, name]) => (rules.has(id) ? [[name]] : [])));
};

const reads: Template = (entry) => ({ can: ['read ', ...storagesOf(entry)] });

const readsAndSends: Template = (entry) => {
  const rules = rulesOf(entry);
  const known = addressOf(entry);
  let target: Part[] = ['over the internet'];
  if (rules.has('NET-003')) target = ['to a Discord webhook'];
  else if (rules.has('NET-004')) target = ['to a Telegram bot'];
  else if (known) target = ['to ', known];
  else if (entry.main.link === 'flow') {
    // the secret was followed to here
    const last = entry.main.evidence.at(-1);
    const followed = last?.kind === 'text' && address.exec(last.found)?.[0];
    if (followed) target = ['to ', code(followed)];
  }
  return { can: ['read ', ...storagesOf(entry), ', and send what it finds ', ...target] };
};

const fetches =
  (what: string, then: string): Template =>
  (entry) => {
    const known = addressOf(entry);
    return known
      ? { can: [`${what} from `, known, ` and ${then}`] }
      : { can: [`${what} from the internet and ${then}`, ...nearbyAddressOf(entry)] };
  };

const startsWithSystem: Template = (entry) => {
  const place = placesOf(entry).find(({ rule = entry.main.id }) => rule.startsWith('PERSIST'));
  const through = place ? [', through ', code(place.found)] : [];
  return { can: ['set up a program that starts together with the computer', ...through] };
};

const givenAway = ({ main: { evidence } }: Entry): Part =>
  code(evidence.find(({ kind }) => kind === 'text')?.found ?? '');

const analysis = 'look for tools with which people examine programs, such as Wireshark';

/** Record, so a new rule can't be forgotten */
export const sentences: Record<RuleId, Template> = {
  'CHAIN-001': readsAndSends,
  'CHAIN-002': fetches('download code', 'run it'),
  'CHAIN-003': fetches('download a file', 'start it as a program'),
  'CHAIN-004': can(analysis),
  'CHAIN-005': startsWithSystem,
  'CHAIN-006': (entry) => ({
    can: ['use the text ', textOf(entry), ', which is hidden in the file'],
  }),
  'CHAIN-007': can('run as a native library from the start, which this scan cannot look into'),

  'CHAIN-008': can('download a script and run it'),
  'EXEC-001': can('start other programs'),
  'DEF-007': can('delete the backups of Windows'),
  'DEF-008': can('clear the logs of Windows'),
  'DEF-009': can('keep the task manager and other tools of Windows from starting'),
  'CRED-015': can('get around the protection of the cookies in Chrome and Edge'),
  'CRED-016': can('read the Microsoft sign-ins that Windows keeps'),
  'CRED-017': can('rebuild a crypto wallet app'),
  'SPY-010': can('control a desktop that you cannot see'),
  'PERSIST-011': can('switch programs in the autostart on or off'),
  'NET-016': can('look up its server through an Ethereum name'),
  'DEF-011': can('check whether somebody is debugging it'),
  'EXEC-012': can('run code in memory that was never a file'),
  'EXEC-013': can('put its own code into a program that is already running'),
  'EXEC-014': can('compile and run Java code that is not in the file'),
  'EXEC-015': can('download a Java of its own'),
  'EXEC-016': can('download Python and run programs with it'),
  'EXEC-017': can('let a tool of Windows run something from the internet'),
  'EXEC-018': can('load a .NET program into PowerShell without saving it'),
  'EXEC-019': can('start programs so that they do not seem to come from Java'),
  'EXEC-020': can('give someone else a command line on the computer'),
  'EXEC-021': can('reach the machine outside its container'),
  'EXEC-022': can('show a message that demands something for your files'),
  'EXEC-023': can('write over a whole disk'),
  'EXEC-024': can('keep you from using your mouse and keyboard'),
  'EXEC-025': can('attack other servers with floods of data'),
  'LOAD-010': can('download a native library and load it'),
  'LOAD-011': can('decrypt code that is hidden in the file and run it'),
  'OBF-009': nothing,
  'OBF-010': nothing,
  'CHAIN-010': can('encrypt the files in a folder'),
  'BACK-003': can('run server commands that arrive from the game of a player'),
  'BACK-004': can('run server commands that come from the internet'),
  'NET-017': can('reach a server that is hidden in the Tor network'),
  'NET-018': can('connect to a server whose address can change at any time'),
  'NET-019': can('sign in to a fixed FTP server and leave files there'),
  'NET-020': can('use a chat bot whose key is in the file'),
  'NET-021': can('open a link that records your IP address'),
  'NET-022': can('attack old servers and games with a chat message'),
  'NET-023': can('spread to a computer over a remote desktop'),
  'NET-024': can('spread over USB sticks'),
  'NET-025': can('reach other computers in your network'),
  'NET-026': can('let others into your network through a tunnel'),
  'CRED-018': can('open the password vault of Windows'),
  'CRED-019': can('copy passwords out of the memory of Windows'),
  'CRED-020': can('copy the password database of Windows'),
  'CRED-021': can('copy the files of your password manager'),
  'CRED-022': can('read your keys for cloud services'),
  'CRED-023': can('read your keys for publishing code'),
  'CRED-024': can('read your sign-ins for AI tools'),
  'CRED-025': can('copy the keys behind your two-factor codes'),
  'CRED-026': can('copy your sign-ins for Riot, Battle.net or Epic Games'),
  'CRED-027': can('read your chats and sign-ins in messengers'),
  'CRED-028': can('read the servers and passwords saved in WinSCP or PuTTY'),
  'CRED-029': can('look at your friends and subscriptions on Discord'),
  'CRED-030': can('read the password file of a Linux server'),
  'CRED-031': can('read the passwords in the keychain of macOS'),
  'CRED-032': can('fetch the key that protects the passwords in your browser'),
  'CRED-033': can('read the commands you typed into a command line'),
  'CRED-034': can('make Windows keep your password in clear text'),
  'CRED-035': can('ask for the password of your computer in a fake window'),
  'SPY-011': can('see which windows you have open'),
  'SPY-012': can('take pictures of your whole screen'),
  'SPY-013': can('read which websites you have visited'),
  'SPY-014': can('list the programs you have installed'),
  'SPY-015': can('recognise your computer by a number that never changes'),
  'SPY-016': can('read the licence key of your Windows'),
  'SPY-017': can('explore the network of a company or school'),
  'SPY-018': can('take orders from someone who controls your computer'),
  'PERSIST-012': startsWithSystem,
  'PERSIST-013': can('get itself loaded into every program that starts'),
  'PERSIST-014': startsWithSystem,
  'PERSIST-015': can('start in place of your screen saver'),
  'PERSIST-016': can('run every time you open PowerShell'),
  'PERSIST-017': can('create a shortcut that starts a program'),
  'PERSIST-018': can('make Windows crash when you close it'),
  'PERSIST-019': can('keep files on a Linux server from being deleted'),
  'PERSIST-020': can('add an extension to your browser that you did not choose'),
  'PERSIST-021': startsWithSystem,
  'PERSIST-022': can('open a way into Windows from the sign-in screen'),
  'DEF-012': can('change where web addresses lead'),
  'DEF-013': can('blind the checks that Windows runs on scripts'),
  'DEF-014': can('delete the list of commands that were run'),
  'DEF-015': can('change who may open or delete files'),
  'DEF-016': can('switch off the warning for downloaded files'),
  'DEF-017': can('check whether it runs on a virtual computer'),
  'DEF-018': can('look for the protection programs you have'),
  'DEF-019': can('stop the services that protect Windows'),
  'DEF-020': can('switch off the warnings of Windows about unknown programs'),
  'DEF-021': can('switch off the firewall of a Linux server'),
  'DEF-022': can('make your computer trust a foreign certificate'),
  'DEF-023': can('send your internet traffic through another computer'),
  'DEF-024': can('disguise itself as a part of Windows'),
  'DEF-025': can('install a driver that has all rights in Windows'),
  'DEF-026': can('restart Windows without its protection'),
  'MAN-004': is('The file claims to be from the makers of Java or Windows.'),
  'FILE-007': nothing,
  'DEF-010': can('ask which protection programs you have'),
  'CRED-010': can('read your saved Wi-Fi passwords'),
  'CRED-011': can('read your private SSH keys'),
  'CRED-012': can('read your VPN sign-in'),
  'CRED-013': can('borrow the rights of the Windows process that checks sign-ins'),
  'CRED-014': can('look for files with names such as password or wallet'),
  'PERSIST-007': can('create an account or open remote desktop'),
  'PERSIST-010': startsWithSystem,
  'PERSIST-008': can('change who may sign in over SSH'),
  'PERSIST-009': can('pose as a part of Windows'),
  'EXEC-006': can('turn off or restart your computer'),
  'EXEC-007': can('start Java without checking its code'),
  'EXEC-008': can('put code into other programs'),
  'EXEC-009': can('download or unpack files with a tool of Windows'),
  'EXEC-010': can('delete a whole disk or bring the system down'),
  'EXEC-011': can('start itself again as a program of its own'),
  'CHAIN-009': can('let someone on the network type commands on your computer'),
  'NET-015': can('upload files to a free file host'),
  'DEF-006': can('delete itself to hide its traces'),
  'EXEC-005': can('close your browser, Discord or your games'),
  'CRED-009': can('read the cookies of your browser'),
  'SPY-007': can('move the mouse and type for you'),
  'SPY-008': can('set up a program that controls your computer'),
  'SPY-009': can('record from your microphone'),
  'EXEC-002': ifSerious((entry) => ({ can: ['use the system command ', textOf(entry)] })),
  'EXEC-003': can('open files or web pages'),
  'EXEC-004': can('download a script and run it'),
  'LOAD-001': fetches('load code', 'run it'),
  'LOAD-002': can('load or create classes while it runs'),
  'LOAD-003': can('unpack code in memory and run it, without saving it as a file'),
  'LOAD-004': ifSerious((entry) => ({
    can: ['use ', textOf(entry), ', a part of Java whose name it hides'],
  })),
  'LOAD-008': fetches('download a plugin', 'start it on the server'),
  'LOAD-009': fetches('download a script', 'run it'),
  // a weakness many old mods have, not something they do
  'DESER-001': is(
    'The code makes Java objects from what a player or server sends to it, which others can misuse.',
  ),
  'LOAD-007': can('load code into another Java program that is running'),
  'LOAD-006': can('make code from the pixels of a picture'),
  'LOAD-005': can('run code from a .jar file that it has written'),
  'REFL-001': ifSerious((entry) => ({
    can: ['call the method ', textOf(entry), ', whose name it hides'],
  })),
  'REFL-002': can('call methods in a way that hides which ones they are'),
  'NATIVE-001': can('load native libraries'),
  'NATIVE-002': ifSerious(can('start with native code, which this scan cannot look into')),
  'NATIVE-003': ifSerious((entry) => ({
    is: ['The file contains the Windows program ', pathOf(entry), '.'],
  })),
  'NATIVE-004': nothing,
  'NATIVE-006': (entry) => ({
    is: [
      'The Windows program or library ',
      pathOf(entry),
      ' has functions that can read passwords or keys, or download files.',
    ],
  }),
  'NATIVE-005': (entry) => ({
    is: ['The entry ', pathOf(entry), ' can be a packed native library that hides what it is.'],
  }),
  'NATIVE-007': is(
    'Methods of the file were turned into native code, which this scan cannot look into.',
  ),
  'OBF-001': nothing,
  'OBF-002': nothing,
  'OBF-003': nothing,
  'OBF-004': ifSerious(can('decrypt data with a key that is in the file')),
  'OBF-005': nothing,
  'OBF-006': nothing,
  'OBF-007': can('do something serious in a method that it hides from tools that show code'),
  'OBF-008': is(
    'The file has a method with a name like those that the attack fractureiser gave to its own.',
  ),
  'SCAN-003': nothing,
  'SCAN-004': nothing,

  'NET-001': can('connect to the internet'),
  'NET-002': can('wait for connections from other programs or computers'),
  'NET-003': can('send messages to a fixed Discord channel through a webhook'),
  'NET-004': can('send messages through a Telegram bot'),
  // only lower for GitHub, where update checks read a file
  'NET-005': (entry) =>
    isSerious(entry.main.severity)
      ? { can: ['read a text from ', addressOf(entry) ?? 'a paste site'] }
      : { can: ['read files from GitHub'] },
  'NET-006': (entry) => ({
    can: [
      'use the server ',
      addressOf(entry) ?? 'at a fixed address',
      ', which is only known by its IP address',
    ],
  }),
  'NET-007': can('ask a web service for your public IP address'),
  'NET-008': can('read a text from a blockchain, which can be changed at any time'),
  'NET-011': can('connect to a server without checking who it is'),
  'NET-012': can('look up addresses in a way that filters do not see'),
  'NET-013': can('send data to a service that records what it gets'),
  'NET-014': can('hide both where it connects and who answers'),
  'NET-009': (entry) => ({ can: ['use a file from ', addressOf(entry) ?? 'a file host'] }),

  'CRED-001': reads,
  'CRED-002': reads,
  'CRED-003': reads,
  'CRED-004': reads,
  'CRED-005': reads,
  'CRED-006': reads,
  'CRED-007': (entry) => ({
    can: ['hand ', ...storagesOf(entry), ' to another program that it starts'],
  }),
  'CRED-008': can('read passwords that Windows and other programs have stored encrypted'),
  'SPY-001': can('read the clipboard'),
  'SPY-002': can('take pictures of the whole screen'),
  'SPY-003': can('see every key you press, also outside the game'),
  'SPY-004': can('list the running programs'),
  'SPY-005': can('replace the address of a cryptocurrency wallet that you have copied'),
  'SPY-006': can('use the camera'),
  'MINE-001': (entry) => ({
    can: ['mine cryptocurrency for somebody else, with ', textOf(entry)],
  }),
  'PERSIST-001': startsWithSystem,
  'PERSIST-002': startsWithSystem,
  'PERSIST-003': startsWithSystem,
  'PERSIST-004': startsWithSystem,
  'PERSIST-005': can('change the Discord app, so that it runs other code when it starts'),
  'PERSIST-006': can('change how a launcher starts the game, so that it runs other code first'),
  'DEF-001': (entry) => ({ can: ['change the protection of Windows, with ', textOf(entry)] }),
  'DEF-002': can(analysis),
  'DEF-003': can('hide files, so that you do not see them in their folder'),
  'DEF-004': can('get administrator rights without the question that Windows asks'),

  'FILE-001': ifSerious((entry) => ({
    is: ['The file contains the script ', pathOf(entry), ', which Minecraft itself never runs.'],
  })),
  'FILE-002': (entry) => ({ is: ['The entry ', pathOf(entry), ' is not what its name says.'] }),
  'FILE-003': ifSerious((entry) => ({
    is: ['The file has code under the name ', pathOf(entry), ', which does not look like code.'],
  })),
  'FILE-004': nothing,
  'ZIP-002': is(
    'The file shows different contents to different programs, so a check can miss a part.',
  ),
  'ZIP-003': ifSerious((entry) => ({ is: ['The file has the entry ', pathOf(entry), ' twice.'] })),
  'ZIP-004': ifSerious(is('Some entries of the file share the same data.')),
  'ZIP-005': is('The file has entries whose path leads out of its folder.'),
  'ZIP-007': is('The file has folders that Windows cannot create.'),
  'ZIP-008': is('The file has an entry that unpacks to a huge size.'),
  'ZIP-006': is('The file has entries that Java itself cannot open.'),
  'SIG-001': nothing,
  'SIG-002': is('The file was changed after its author had signed it.'),
  'TIME-001': nothing,
  'FILE-005': (entry) => ({ is: ['The picture ', pathOf(entry), ' carries other data.'] }),
  'FILE-006': ifSerious(is('The file carries a private key.')),
  'FS-003': ifSerious(can('copy itself into the folders of other launchers')),
  'GAME-001': (entry) => ({
    can: ['send the command ', givenAway(entry), ' in your name or that of the server'],
  }),
  'BACK-001': can('make a player an operator because of what they write, or when they join'),
  'BACK-002': can('run commands of the server when a player writes a certain text in the chat'),
  'PACK-001': (entry) => ({
    is: ['The modpack downloads files from an unusual address: ', textOf(entry), '.'],
  }),
  'PACK-002': is('The modpack puts files outside the folder of the game.'),
  'PACK-003': (entry) => ({
    is: ['The modpack has settings that start something else with the game: ', textOf(entry), '.'],
  }),
  'FS-002': can('change other .jar files on the computer'),
  'META-010': (entry) => ({
    is: ['The file has a package with a misleading name: ', textOf(entry), '.'],
  }),
  'IOC-001': (entry) => ({
    is: [
      'The file has something in common with files that researchers reported: ',
      textOf(entry),
      '.',
    ],
  }),
  'IOC-002': is('Researchers named exactly this file, or one inside it, in a report.'),
  'META-001': nothing,
  'META-002': ifSerious(is('A class that the file names as its start is missing.')),
  'META-003': nothing,
  'META-007': can('also be started by a double click'),
  'META-009': can(
    'connect to the internet and load or start something, but it never uses the game',
  ),
  'MAN-001': can('change the code of other classes while they run, also of the game'),
  'MAN-002': nothing,
  'MAN-003': is('The file asks Java to load classes from a place outside its folder.'),
  'NAME-001': is('The name of the file is misleading.'),
};
