import {
  classLiteral,
  type ClassFacts,
  type Place,
  type Reference,
  type Text,
} from '../extract/classFacts';
import { isHiding } from '../bytecode/values';
import { excerpt } from '../extract/excerpt';
import { isWorse, shiftSeverity, type Evidence, type Severity } from '../findings';
import { factOfCall } from './callRules';
import type { RuleId } from './catalogue';
import type { FactId, Match } from './match';
import { findReport, publishedText } from './published';
import { requiredWords } from './requiredWords';
import { findAddressInUrl, isBareAddress } from './publicAddress';
import { isRule, ruleSeverities } from './severities';
import { textCombinations, textRules } from './textRules';
import { findWindowsName, windowsNames, windowsPairs } from './windowsNames';

// `.jar` is mostly a file filter, and `.exe` alone an ending for temp files
const programName = /\.(?:exe|bat|cmd|ps1|vbs|scr|msi)$|[\w-]\.jar$/i;
// already installed, used to open folders or read hardware info
const systemProgram = /(?:^|[\\/])(?:explorer|notepad|cmd|powershell|pwsh|java|javaw)\.exe$/i;
// XML namespaces and Mojang's servers
const namedHost =
  /^https?:\/\/(?!(?:www\.w3\.org|xml\.org|java\.sun\.com|xmlns\.jcp\.org|(?:maven|xml)\.apache\.org|(?:[\w-]{1,63}\.){1,3}(?:mojang\.com|minecraft\.net|minecraftservices\.com))(?:\/|$))[^/]{0,300}\.\w/i;
const webAddress = /^https?(?:$|:\/\/)/i;
// where plugins get libraries from
const libraryRepository =
  /^https:\/\/(?:repo1?\.maven\.(?:org|apache\.org)|repo\.papermc\.io|libraries\.minecraft\.net|maven\.fabricmc\.net|maven\.(?:neo|minecraft)forged?\.net|oss\.sonatype\.org)\//;
const hiddenClassName = /^java[./](?:lang[./](?:Runtime|ProcessBuilder)|net[./]URLClassLoader)$/;

export const baseSeverity = (id: FactId): Severity => (isRule(id) ? ruleSeverities[id] : 'info');

// not a placeholder like <player> in a usage text
const playerName = String.raw`(?!(?:player|name|target|user|username|playername|someone|everyone|all|amount|nick)\b)\w{3,16}`;
// \u0001: filled in at runtime
const givesAway = new RegExp(
  String.raw`^/?(?:(?:pay|money (?:pay|send|give)|eco(?:nomy)? give) ${playerName}(?:[\s\u0001]|$)|(?:trust|op) ${playerName}$|(?:lp|luckperms) user ${playerName} (?:permission set|parent (?:add|set)) )`,
);
const launcherFolder =
  /(?:^|[\\/])(?:PrismLauncher|PolyMC|MultiMC|ATLauncher|GDLauncher\w*|ModrinthApp|com\.modrinth\.theseus|\.lunarclient|\.feather|\.technic|\.minecraft)(?:$|[\\/])|curseforge[\\/]+minecraft[\\/]+Instances/i;

// JNA wrappers etc. for Windows, keyboard or camera
const wrapper =
  /(?:^|\/)(?:jna\/platform|jnativehook|lwjgl\/system|sarxos\/webcam|bytedeco|oshi)\//;
// Netty has a decoder for Java objects that may be unused
const netty = /(?:^|\/)io\/netty\//;
// they look for the key of whoever uses them
const cloudLibrary = /(?:^|\/)(?:google\/(?:auth|api)|amazonaws|software\/amazon|awssdk|azure)\//;
const isCloudLibrary = (id: FactId, path: string) => id === 'CRED-022' && cloudLibrary.test(path);
const aboutDevices: readonly (FactId | null)[] = [
  ...(['SPY-003', 'SPY-006', 'CRED-008', 'DEF-017'] as const),
  ...windowsNames.map(({ id }) => id),
];

// Bitcoin and Ethereum; the second line is how a regex for them starts
const walletAddress = new RegExp(
  [
    String.raw`^(?:bc1[a-z0-9]{25,60}|0x[0-9a-fA-F]{40}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$`,
    String.raw`\[13\]\[[^\]]{4,40}\]\{2\d,3\d\}|\bbc1[[(]|\b0x\[[^\]]{4,20}\]\{40\}`,
  ].join('|'),
);

// MinecraftSessionService.joinServer, mods have it under other owners too
const isSignIn = ({ name }: Reference) => name === 'joinServer';
// called first by Fabric, Quilt and plugin servers
const startMethod =
  /^(?:onInitialize(?:Client|Server)?|onPreLaunch|onEnable|onLoad|onProxyInitialization)\(/;

// Class.getResource, ClassLoader.getResources, URLClassLoader.findResource
const isResource = ({ name, descriptor }: Reference) =>
  /^(?:get|find)Resources?$/.test(name) && descriptor.startsWith('(Ljava/lang/String;)');

const isHidden = ({ hiding }: Pick<Text, 'hiding'>) => isHiding(hiding);
const isNetwork = ({ owner, name }: Reference) =>
  owner.startsWith('java/net/') && name !== classLiteral;

export function matchClass(path: string, facts: ClassFacts): Match[] {
  const matches: Match[] = [];
  const add = (id: FactId, evidence: Evidence, severity = baseSeverity(id)) =>
    matches.push({ id, evidence, severity });

  let usesNetwork = false;
  const inMemory = new Set<string | null>();
  const readsJar = new Set(facts.references.filter(isResource).map(({ method }) => method));
  for (const reference of facts.references) {
    usesNetwork ||= isNetwork(reference);
    const windows = findWindowsName(reference.name);
    if (windows && !wrapper.test(path)) {
      add(windows.id, callEvidence(path, reference), windows.severity);
    }
    const called = factOfCall(reference);
    const isOffer =
      (aboutDevices.includes(called) && wrapper.test(path)) ||
      (called === 'reads-objects' && netty.test(path));
    const fact = isOffer ? null : called;
    if (fact) add(fact, callEvidence(path, reference));
    if (fact === 'NET-001' && !readsJar.has(reference.method)) {
      add('connects', callEvidence(path, reference));
    }
    if (fact === 'NET-001' && reference.owner === 'java/net/Socket') {
      add('opens-socket', callEvidence(path, reference));
    }
    if (fact === 'url-loader') add('LOAD-002', callEvidence(path, reference));
    if (fact === 'LOAD-002') add('defines', callEvidence(path, reference));
    if (reference.name === 'ALLATORIxDEMO') add('OBF-009', callEvidence(path, reference));
    if (fact === 'reads-memory') inMemory.add(reference.method);
  }
  for (const text of facts.texts) matches.push(...matchCodeText(path, text, usesNetwork));
  for (const method of facts.natives) {
    const severity = startMethod.test(method) ? 'medium' : undefined;
    add('NATIVE-002', methodEvidence(path, { method, offset: null }), severity);
  }
  for (const { id, patterns } of textCombinations) {
    const found = patterns.map((pattern) => facts.texts.find(({ value }) => pattern.test(value)));
    if (found.every((text) => text !== undefined)) {
      for (const text of found) add(id, textEvidence(path, text));
    }
  }
  matches.push(...matchWindowsPairs(path, facts), ...matchHostsFile(path, facts));
  const signsIn = new Set(facts.references.filter(isSignIn).map(({ method }) => method));
  for (const { id, evidence } of [...matches]) {
    if (id === 'CRED-001' && !signsIn.has(evidence.method)) add('takes-token', evidence, 'info');
  }
  const loaders = matches.filter(({ id }) => id === 'url-loader');
  matches.push(
    ...loadsFromWeb(
      path,
      facts,
      loaders.map(({ evidence }) => evidence),
    ),
  );
  for (const { id, evidence } of [...matches]) {
    if (id === 'opens-archive' && inMemory.has(evidence.method)) add('memory-archive', evidence);
  }
  for (const reference of facts.bootstraps) add('REFL-002', callEvidence(path, reference));
  for (const reference of keysToDecrypt(facts)) add('OBF-004', callEvidence(path, reference));
  matches.push(...matchLookups(path, facts));
  for (const place of facts.stopped) add('SCAN-003', methodEvidence(path, place));
  return matches;
}

function matchWindowsPairs(path: string, { references, texts }: ClassFacts): Match[] {
  if (wrapper.test(path)) return [];
  return windowsPairs.flatMap(({ id, names }) => {
    const found = names.map((name) => {
      const call = references.find((reference) => name.test(reference.name));
      if (call) return callEvidence(path, call);
      const text = texts.find(({ value }) => name.test(value));
      return text && textEvidence(path, text);
    });
    if (found.includes(undefined)) return [];
    return found.flatMap((evidence) =>
      evidence ? [{ id, severity: baseSeverity(id), evidence }] : [],
    );
  });
}

const hostsFile = /(?:^\/etc|\bdrivers[\\/]+etc)[\\/]+hosts$/i;

// DEF-012. Libraries read this file to look up names, they never write there.
function matchHostsFile(path: string, { references, texts }: ClassFacts): Match[] {
  const file = texts.find(({ value }) => hostsFile.test(value));
  const write = file && references.find((reference) => factOfCall(reference) === 'writes');
  if (!write) return [];
  return [textEvidence(path, file), callEvidence(path, write)].map((evidence) => ({
    ...{ id: 'DEF-012', severity: baseSeverity('DEF-012') },
    evidence,
  }));
}

export function matchSharedFacts(path: string, facts: ClassFacts): Match[] {
  const usesNetwork = facts.references.some(isNetwork);
  const matches = facts.texts.flatMap((text) => matchCodeText(path, text, usesNetwork));
  const loaders = facts.references.filter((reference) => factOfCall(reference) === 'url-loader');
  matches.push(...loadsFromWeb(path, facts, loaders), ...matchLookups(path, facts));
  for (const reference of keysToDecrypt(facts)) {
    const evidence = callEvidence(path, reference);
    matches.push({ id: 'OBF-004', severity: baseSeverity('OBF-004'), evidence });
  }
  for (const place of facts.stopped) {
    matches.push({ id: 'SCAN-003', severity: 'low', evidence: methodEvidence(path, place) });
  }
  return matches;
}

// OBF-004. Mac needs a key too, but hides nothing.
const keysToDecrypt = ({ keys, references }: ClassFacts) =>
  references.some(({ owner }) => owner === 'javax/crypto/Cipher') ? keys : [];

// build tools never rename these, so there's no reason to hide them
const javaClass = /^(?:java|javax|jdk|sun|com[./]sun)[./]/;
const tellingMethod =
  /^(?:exec|start|getRuntime|load|loadLibrary|loadClass|defineClass|defineAnonymousClass|addURL|openStream|openConnection|invoke|newInstance)$/;

const matchLookups = (path: string, { lookups }: ClassFacts): Match[] =>
  lookups.map(({ isClass, ...name }) => {
    const id = isClass ? 'LOAD-004' : 'REFL-001';
    const isTelling = (isClass ? javaClass : tellingMethod).test(name.value);
    return { id, severity: isTelling ? 'medium' : 'low', evidence: textEvidence(path, name) };
  });

export function matchCodeText(path: string, text: Text, usesNetwork = false): Match[] {
  const matches = matchText(path, text);
  const add = (id: FactId, severity = baseSeverity(id)) =>
    matches.push({ id, evidence: textEvidence(path, text), severity });
  const { value, hiding } = text;
  if (isBareAddress(value) && (usesNetwork || isHidden(text))) {
    add('NET-006', withHiding('medium', text));
  }
  const isProgram = programName.test(value) && !systemProgram.test(value);
  const isAddress = namedHost.test(value) && !libraryRepository.test(value);
  const isClass = isHidden(text) && hiddenClassName.test(value);
  if (isProgram) add('program-name');
  if (/\.jar$/i.test(value)) add('jar-name');
  if (/(?:^|[\\/])javaw?(?:\.exe)?$/i.test(value)) add('java-program');
  if (isAddress) add('web-address', 'info');
  if (givesAway.test(value)) add('gives-away');
  if (launcherFolder.test(value)) add('launcher-folder');
  if (walletAddress.test(value)) add('wallet-address');
  if (isClass) add(value.endsWith('URLClassLoader') ? 'url-loader' : 'EXEC-001');
  if (isHidden(text) && (isProgram || isAddress || isClass)) add('hidden-name', 'info');
  // already counted where it was hidden
  if (text.field !== undefined) return matches;
  if (hiding === 'characters' && value.length >= 4) add('OBF-001');
  if (hiding === 'base64' || hiding === 'hex' || hiding === 'invisible') add('OBF-002');
  if (hiding === 'method' && value.length >= 4) add('OBF-003');
  return matches;
}

export function matchText(path: string, text: Text): Match[] {
  const { value } = text;
  const lower = value.toLowerCase();
  if (!words.some((word) => lower.includes(word)) && !otherText.test(value)) return [];
  // one match per rule and text, the most serious
  const found = new Map<RuleId, { severity: Severity; at: number }>();
  const add = (id: RuleId, severity: Severity, at: number) => {
    const known = found.get(id);
    if (!known || isWorse(severity, known.severity)) found.set(id, { severity, at });
  };
  for (const { id, pattern, severity, needs } of quickRules) {
    if (needs && !needs.some((word) => lower.includes(word))) continue;
    const at = value.search(pattern);
    if (at >= 0 && !(aboutDevices.includes(id) && wrapper.test(path)) && !isCloudLibrary(id, path))
      add(id, severity ?? baseSeverity(id), at);
  }
  const report = findReport(value);
  if (report) add('IOC-001', baseSeverity('IOC-001'), report.at);
  const address = findAddressInUrl(value);
  if (address !== null) add('NET-006', baseSeverity('NET-006'), address);
  return [...found].map(([id, { severity, at }]) => ({
    id,
    severity: withHiding(severity, text),
    evidence: {
      ...textEvidence(path, text),
      found: excerpt(value, at),
      ...(id === 'IOC-001' && report && { report: report.id }),
    },
  }));
}

const quickRules = textRules.map((rule) => ({ ...rule, needs: requiredWords(rule.pattern) }));
// Hardly any text matches, so test once for all. A word that has another one in it adds nothing.
const allWords = [...new Set(quickRules.flatMap(({ needs }) => needs ?? []))];
const words = allWords.filter(
  (word) => !allWords.some((other) => other !== word && word.includes(other)),
);
const otherText = new RegExp(
  [
    ...quickRules.flatMap(({ needs, pattern }) => (needs ? [] : pattern.source)),
    ...[publishedText.source, String.raw`://\d`],
  ].join('|'),
  'i',
);

const withHiding = (severity: Severity, text: Text) =>
  isHidden(text) ? shiftSeverity(severity, 1) : severity;

// `new URL(text)`, `URI.create(text)`. Loaders for local files get theirs from a File.
const makesUrl = ({ owner, name, descriptor }: Reference) =>
  (owner === 'java/net/URL' || owner === 'java/net/URI') &&
  (name === '<init>' || name === 'create') &&
  descriptor.startsWith('(Ljava/lang/String;');

// LOAD-001. Without a URL made in that method, the address may just be part of a message.
function loadsFromWeb(path: string, facts: ClassFacts, loaders: Pick<Place, 'method'>[]): Match[] {
  const methods = new Set(loaders.map(({ method }) => method));
  if (methods.size === 0) return [];
  const makers = new Set(facts.references.filter(makesUrl).map(({ method }) => method));
  return facts.texts
    .filter(({ value }) => webAddress.test(value))
    .map((text) => {
      const isUsed = makers.has(text.method) || isHidden(text);
      const severity = methods.has(text.method) && isUsed ? 'high' : 'medium';
      return {
        id: 'LOAD-001',
        severity: libraryRepository.test(text.value) ? shiftSeverity(severity, -1) : severity,
        evidence: textEvidence(path, text),
      };
    });
}

const callEvidence = (path: string, { owner, name, method, offset }: Reference): Evidence => ({
  ...{ path, kind: 'call', method, offset, hiding: null },
  found: `${owner.replaceAll('/', '.')}.${name}`,
});

const textEvidence = (
  path: string,
  { value, hiding, method, offset, from, field }: Text,
): Evidence => ({
  ...{ path, kind: 'text', method, offset, hiding },
  found: excerpt(value),
  ...(from !== undefined && { from: excerpt(from) }),
  ...(field !== undefined && { field: excerpt(field.replaceAll('/', '.')) }),
});

const methodEvidence = (path: string, { method, offset }: Place): Evidence => ({
  ...{ path, kind: 'method', method, offset, hiding: null, found: '' },
});
