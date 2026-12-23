import type { Indicator } from '../indicator';
import { attack, mmpa } from './sources';

export const minecraftIndicators = [
  {
    id: 'GAME-001',
    severity: 'high',
    title: 'Sends a command that gives something to a fixed player',
    looksFor:
      'A text such as /pay, /money pay, /eco give, /trust, /op, or /lp user with permission set or parent add, followed by one certain player name, and a call that sends a chat message or a command, in the same method or at most two calls away. Placeholders such as <player> and words such as player or amount do not count.',
    why: 'A mod can type for you. A name that is written into the code gets your money or rights on every server where the command exists.',
    legitimateUses:
      'Mods that somebody made for a single server or for themselves. A mod for everyone has no reason to name one player.',
    evidence: ['call', 'text'],
    sources: [
      attack('T1657', 'Financial Theft'),
      {
        title: 'EssentialsX: commands and their use',
        url: 'https://essinfo.xeya.me/commands.html',
      },
    ],
  },
  {
    id: 'BACK-001',
    severity: 'medium',
    title: 'Makes a player an operator when they chat or join',
    looksFor:
      'In a plugin, a method that handles a chat message, a command, joining or another action of a player and leads in a few calls to setOp(true) that is not taken back in the same method. It counts as High if the method also compares something with a fixed text, such as a password or a name.',
    why: 'An operator can do everything on a server. Comet, a plugin from 2023, waited for a password in the chat and then obeyed whoever had written it.',
    legitimateUses:
      'Plugins with which owners log in as operator, and small plugins that somebody made for a single server.',
    evidence: ['method', 'call', 'text'],
    sources: [mmpa, attack('T1098', 'Account Manipulation')],
  },
  {
    id: 'BACK-002',
    severity: 'medium',
    title: 'Runs commands of the server or the system after a fixed text in the chat',
    looksFor:
      'In a plugin, a method that handles chat messages or typed commands, compares something with a fixed text and leads in a few calls to dispatchCommand with the console as the sender, or to starting a program. It counts too when the handler itself calls the console, without a text that can be read, because the trigger word can be hidden.',
    why: 'Whoever knows the text can use the console without any rights. Several plugins that took over servers were built like this. Some rebuild the word at runtime to keep it out of the file.',
    legitimateUses:
      'Plugins with commands of their own that start with a sign such as a dot, which run the command from another method after reading their settings.',
    evidence: ['call', 'text'],
    sources: [mmpa, attack('T1059', 'Command and Scripting Interpreter')],
  },
] as const satisfies readonly Indicator[];

const mrpack = {
  title: 'Modrinth: the format .mrpack',
  url: 'https://support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack',
};

export const packIndicators = [
  {
    id: 'PACK-001',
    severity: 'medium',
    title: 'Modpack downloads from an unusual address',
    looksFor:
      'In modrinth.index.json, a download that is not from Modrinth, CurseForge, GitHub or GitLab, or not over https.',
    why: 'Most mods of a pack are not in the file but fetched when it is installed. From an address of its own, the author can replace them at any time.',
    legitimateUses: 'Packs for a single server that has its own place for files.',
    evidence: ['metadata'],
    sources: [mrpack],
  },
  {
    id: 'PACK-002',
    severity: 'high',
    title: 'Modpack puts files outside the game folder',
    looksFor:
      'In modrinth.index.json, a file whose path is absolute or goes up with "..". The format forbids both.',
    why: 'A launcher that does not check this could write a program to a place from which the computer starts it.',
    legitimateUses: 'None.',
    evidence: ['metadata'],
    sources: [
      mrpack,
      { title: 'Snyk: Zip Slip', url: 'https://security.snyk.io/research/zip-slip-vulnerability' },
    ],
  },
  {
    id: 'PACK-003',
    severity: 'medium',
    title: 'Modpack starts something together with the game',
    looksFor:
      'In instance.cfg of Prism Launcher or MultiMC, a command to run before, around or after the game, or a Java agent among the options for Java. It counts as Low while the launcher ignores the setting because it is switched off.',
    why: 'Such a command runs outside the game and can do anything you can do.',
    legitimateUses:
      'Packs that update themselves with packwiz, and settings for graphics cards on Linux.',
    evidence: ['metadata'],
    sources: [
      {
        title: 'Prism Launcher: custom commands',
        url: 'https://prismlauncher.org/wiki/help-pages/custom-commands/',
      },
      {
        title: 'Prism Launcher: names of the settings',
        url: 'https://github.com/PrismLauncher/PrismLauncher/blob/develop/launcher/BaseInstance.cpp',
      },
    ],
  },
] as const satisfies readonly Indicator[];
