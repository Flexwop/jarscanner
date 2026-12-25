import type { Evidence, Severity } from '../findings';
import type { Descriptor } from '../metadata/descriptor';
import { baseSeverity } from './classRules';
import type { RuleId } from './catalogue';
import type { Match } from './match';

export interface WholeJar {
  // empty if the browser gave none
  fileName: string;
  descriptors: readonly Descriptor[];
  // without nested jars
  ownClasses: readonly string[];
  hasModAnnotation: boolean;
  // only if that class is in the file
  mainClass: string | null;
}

export function matchJar(jar: WholeJar): Match[] {
  return [
    ...matchFileName(jar.fileName),
    ...matchMetadata(jar),
    ...matchClassNames(jar.ownClasses),
    ...matchLongNames(jar.ownClasses),
    ...matchLookAlikes(jar.ownClasses),
  ];
}

function match(id: RuleId, found: string, severity: Severity = baseSeverity(id)): Match {
  const evidence: Evidence = {
    ...{ path: '', kind: 'metadata', found, method: null, offset: null, hiding: null },
  };
  return { id, severity, evidence };
}

// https://trojansource.codes/
const turnsText = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const doubleEnding =
  /\.(?:pdf|docx?|xlsx?|pptx?|txt|png|jpe?g|gif|webp|mp[34]|avi|mkv|mov|wav|zip|rar|7z|exe|msi|scr|bat|cmd)\s*\.jar$/i;
const pushedOut = /\s{8,}\.\w+$/;

// NAME-001
function matchFileName(name: string): Match[] {
  const isTrick = turnsText.test(name) || doubleEnding.test(name) || pushedOut.test(name);
  return isTrick ? [match('NAME-001', name)] : [];
}

function matchMetadata({ descriptors, hasModAnnotation, mainClass, ownClasses }: WholeJar) {
  if (descriptors.length === 0) {
    return ownClasses.length > 0 && !hasModAnnotation
      ? [match('META-001', 'No metadata file of a mod loader or server')]
      : [];
  }
  const matches: Match[] = [];
  const paths = [...new Set(descriptors.map(({ path }) => path))];
  if (paths.length > 1) matches.push(match('META-003', paths.join(', ')));
  if (mainClass !== null) matches.push(match('META-007', `Main-Class: ${mainClass}`));
  return matches;
}

// the game, the loaders and the servers
const realPackages = [
  ...['net/fabricmc', 'net/minecraft', 'net/minecraftforge', 'net/neoforged', 'org/quiltmc'],
  ...['org/bukkit', 'org/spigotmc', 'io/papermc', 'com/velocitypowered', 'com/mojang'],
  'org/spongepowered',
];

// META-010: package one or two letters away from a real one
function matchLookAlikes(classes: readonly string[]): Match[] {
  const packages = new Set(classes.map((name) => name.split('/', 2).join('/')));
  return [...packages].slice(0, maxPackages).flatMap((name) => {
    if (realPackages.includes(name)) return [];
    const real = realPackages.find((known) => isLike(name, known));
    return real
      ? [match('META-010', `${name.replace('/', '.')}, like ${real.replace('/', '.')}`)]
      : [];
  });
}

const maxPackages = 1000;

// same first part, second one at most two letters off
function isLike(name: string, real: string): boolean {
  const [first, second = ''] = name.split('/');
  const [realFirst, realSecond = ''] = real.split('/');
  if (first !== realFirst || Math.abs(second.length - realSecond.length) > 2) return false;
  return second.length >= 6 && distance(second, realSecond) <= 2;
}

// Levenshtein
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      next.push(Math.min(swap, (row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1));
    }
    row = next;
  }
  return row.at(-1) ?? 0;
}

const minClasses = 20;
const minShare = 0.5;
// not valid in Java source, or made to look alike
const impossibleName =
  /^(?:do|if|for|int|new|try|byte|case|char|else|goto|long|this|void|enum|null|true|false|class|super|while|final|short|float|static|return|public)$|^(?=.*l)(?=.*I)[Il1]{4,}$|^[O0o]{5,}$/;

// OBF-005. Fabric's `class_1234` and Forge's `m_1234_` are longer.
function matchClassNames(classes: readonly string[]): Match[] {
  const names = classes.map(simpleName).filter((name) => !/^(?:package|module)-info$/.test(name));
  if (names.length < minClasses) return [];
  const odd = names.filter((name) => name.length <= 2 || impossibleName.test(name));
  if (odd.length < names.length * minShare) return [];
  const examples = [...new Set(odd)].slice(0, 5).join(', ');
  return [match('OBF-005', `${odd.length} of ${names.length} classes, e.g. ${examples}`)];
}

const longName = 100;
const minLong = 3;

// OBF-006. Generated classes are long too, but not this long.
function matchLongNames(classes: readonly string[]): Match[] {
  const long = classes.map(simpleName).filter((name) => name.length >= longName);
  if (long.length < minLong) return [];
  const example = `${long[0]?.slice(0, 60)}...`;
  return [
    match('OBF-006', `${long.length} names of ${longName} or more characters, e.g. ${example}`),
  ];
}

// `com/example/A$B` -> `B`
function simpleName(name: string): string {
  const [outer = '', ...inner] = name.slice(name.lastIndexOf('/') + 1).split('$');
  return inner.findLast((part) => /^\D/.test(part)) ?? outer;
}
