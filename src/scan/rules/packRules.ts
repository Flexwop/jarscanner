import { parseJson } from '../metadata/json';
import { field, list, text, texts } from '../metadata/values';
import type { Severity } from '../findings';
import { cutName } from '../extract/excerpt';
import { baseSeverity } from './classRules';
import type { RuleId } from './catalogue';
import type { Match } from './match';

const packIndex = 'modrinth.index.json';
// Prism Launcher or MultiMC
const instanceFile = /(?:^|\/)instance\.cfg$/;

export const isPackFile = (name: string) => name === packIndex || instanceFile.test(name);

export function matchPack(path: string, source: string): Match[] {
  return path === packIndex ? matchIndex(path, source) : matchInstance(path, source);
}

// hosts Modrinth allows in packs, and CurseForge's
// https://support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack
const usualHosts = new Set([
  ...['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com'],
  ...['edge.forgecdn.net', 'mediafilez.forgecdn.net', 'mediafiles.forgecdn.net'],
]);
const maxFiles = 50_000;

function matchIndex(path: string, source: string): Match[] {
  const files = list(field(parseJson(source).value, 'files')).slice(0, maxFiles);
  return files.flatMap((file): Match[] => {
    const target = text(field(file, 'path')) ?? '';
    const matches = texts(field(file, 'downloads'))
      .filter((address) => !isUsual(address))
      .map((address) => match('PACK-001', path, `${address} for ${target}`));
    // path traversal, forbidden by the format
    if (/(?:^|[\\/])\.\.(?:[\\/]|$)|^[\\/]|^[a-z]:/i.test(target)) {
      matches.push(match('PACK-002', path, target));
    }
    return matches;
  });
}

function isUsual(address: string): boolean {
  try {
    const { protocol, hostname, username } = new URL(address);
    return protocol === 'https:' && username === '' && usualHosts.has(hostname);
  } catch {
    return false;
  }
}

/** https://github.com/PrismLauncher/PrismLauncher/blob/develop/launcher/BaseInstance.cpp */
const commands = ['PreLaunchCommand', 'PreLoadCommand', 'WrapperCommand', 'PostExitCommand'];

function matchInstance(path: string, source: string): Match[] {
  const settings = new Map<string, string>();
  for (const line of source.split(/\r?\n/, maxFiles)) {
    const at = line.indexOf('=');
    if (at > 0) settings.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  const isOn = (name: string) => settings.get(name)?.toLowerCase() === 'true';
  // ignored by the launcher while switched off
  const severity = (name: string) => (isOn(name) ? undefined : 'low');
  const matches = commands.flatMap((name) => {
    const value = settings.get(name) ?? '';
    return /^(?:""|'')?$/.test(value)
      ? []
      : [match('PACK-003', path, `${name}=${value}`, severity('OverrideCommands'))];
  });
  const options = settings.get('JvmArgs') ?? '';
  if (/-(?:javaagent|agentpath|agentlib):/.test(options)) {
    matches.push(match('PACK-003', path, `JvmArgs=${options}`, severity('OverrideJavaArgs')));
  }
  return matches;
}

function match(
  id: RuleId,
  path: string,
  found: string,
  severity: Severity = baseSeverity(id),
): Match {
  return {
    ...{ id, severity },
    evidence: {
      ...{
        path,
        kind: 'metadata',
        found: cutName(found),
        method: null,
        offset: null,
        hiding: null,
      },
    },
  };
}
