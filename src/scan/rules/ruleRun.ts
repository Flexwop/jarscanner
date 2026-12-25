import type { ClassFile } from '../classfile/classFile';
import type { ClassFacts } from '../extract/classFacts';
import type { FileType } from '../extract/fileType';
import { severities, shiftSeverity, shortenPlace, type Finding } from '../findings';
import type { Descriptor, DescriptorFormat } from '../metadata/descriptor';
import { hiddenText } from '../extract/base64';
import type { ProblemKind } from '../problems';
import type { SignatureCheck } from '../signature/checkSignature';
import type { FlowLimits } from '../flow/secretFlow';
import { CallGraph } from '../graph/callGraph';
import { EntryPoints, modAnnotation } from '../graph/entryPoints';
import { GraphClasses, type GraphLimits } from '../graph/graphClasses';
import {
  matchHuge,
  matchProblem,
  matchReservedName,
  matchSignature,
  matchTimes,
  matchUndeclared,
  type DatedClass,
} from './archiveRules';
import { followSecrets, type SecretReading } from './secretRules';
import { matchTrust } from './trustRules';
import { matchPicture } from './pictureRules';
import { findChains, isUnreached } from './chains';
import { matchClass, matchSharedFacts, matchText } from './classRules';
import { matchEntrypoints } from './entrypointRules';
import { matchKnownFile, type FileHashes } from './knownHashes';
import { matchMethods, matchNativeTool } from './methodRules';
import { matchPublishedClass } from './published';
import { matchFile, matchStoredKey, matchPacked, matchWindowsProgram } from './fileRules';
import { isPackFile, matchPack } from './packRules';
import { matchServer } from './serverRules';
import { matchSelfSpread } from './spreadRules';
import { matchLoaderOnly } from './loaderOnly';
import { matchJar } from './jarRules';
import type { Match } from './match';
import { MatchLog, type RulePlaces } from './matchLog';
import { matchManifest } from './manifestRules';
import { isRule } from './severities';

const serverFormats: readonly DescriptorFormat[] = ['bukkit', 'paper', 'bungee', 'velocity'];
const servicePath = /(?:^|!\/)META-INF\/services\/[^/]+$/;

// Could be a manual or an example, so one step less than in code. Webhooks work wherever they are.
const inTextFile = (match: Match): Match =>
  match.id === 'NET-003' ? match : { ...match, severity: shiftSeverity(match.severity, -1) };

export interface Reading extends SecretReading {
  // the central directory was read to the end
  complete: boolean;
  // nothing damaged or skipped, so unreached code is really unused
  intact: boolean;
  // empty if the browser gave none
  fileName: string;
}

function shorten({ evidence, ...finding }: Finding): Finding {
  return { ...finding, evidence: evidence.map(shortenPlace) };
}

function annotationTypes({ attributes }: ClassFile): string[] {
  return attributes.flatMap((attribute) =>
    'annotations' in attribute ? attribute.annotations.map(({ type }) => type) : [],
  );
}

// about the whole file, so no path
const unfinished = (id: 'SCAN-003' | 'SCAN-004'): Match => ({
  ...{ id, severity: 'low' },
  evidence: { path: '', kind: 'file', found: '', method: null, offset: null, hiding: null },
});

export class RuleRun {
  readonly #log = new MatchLog();
  // without `.class`, all archives
  readonly #classes = new Set<string>();
  readonly #graph: GraphClasses;
  readonly #entryPoints = new EntryPoints();
  readonly #limits: GraphLimits & FlowLimits;
  // outer archive only
  readonly #ownClasses: string[] = [];
  readonly #undeclared: string[] = [];
  readonly #packed: string[] = [];
  #mainClass = '';
  #hasModAnnotation = false;

  constructor(limits: GraphLimits & FlowLimits) {
    this.#limits = limits;
    this.#graph = new GraphClasses(limits);
  }

  // for every entry whose first bytes were read
  addFile(path: string, type: FileType | null): void {
    this.#add(matchFile(path, type));
  }

  // see isPacked
  addPacked(path: string): void {
    this.#packed.push(path);
  }

  addWindowsProgram(path: string, bytes: Uint8Array): void {
    this.#add(matchWindowsProgram(path, bytes));
  }

  addSerialized(path: string, bytes: Uint8Array): void {
    this.#add(matchStoredKey(path, bytes));
  }

  addPicture(path: string, bytes: Uint8Array): void {
    this.#add(matchPicture(path, bytes));
  }

  addHuge(path: string, size: number, packed: number): void {
    this.#add(matchHuge(path, size, packed));
  }

  // the whole jar has no path
  addHashes(path: string, hashes: FileHashes): void {
    this.#add(matchKnownFile(path, hashes));
  }

  addProblem(kind: ProblemKind, path: string): void {
    const match = matchProblem(kind, path);
    if (match) this.#add([match]);
  }

  addUndeclaredJar(path: string): void {
    this.#undeclared.push(path);
  }

  addSignature(check: SignatureCheck): void {
    this.#add(matchSignature(check));
  }

  addTimes(classes: readonly DatedClass[]): void {
    this.#add(matchTimes(classes));
  }

  // also if it can't be parsed
  addClassName(path: string): void {
    // Nested jars share the class path. Java 9+ prefers the copy for its version (multi-release).
    const name = path.slice(path.lastIndexOf('!/') + 1).replace(/^\//, '');
    const className = name.replace(/^META-INF\/versions\/\d+\/|\.class\/?$/g, '');
    this.#classes.add(className);
    this.#add([...matchPublishedClass(path, className), ...matchNativeTool(path, className)]);
    const reservedName = matchReservedName(path);
    if (reservedName) this.#add([reservedName]);
    if (!path.includes('!/')) this.#ownClasses.push(className);
  }

  addClass(path: string, classFile: ClassFile, facts: ClassFacts): void {
    const annotations = annotationTypes(classFile);
    this.#hasModAnnotation ||= annotations.some((type) => modAnnotation.test(type));
    this.#add([
      ...matchClass(path, facts),
      ...matchTrust(path, classFile),
      ...matchMethods(path, classFile),
      ...matchServer(path, classFile, facts),
      ...matchSelfSpread(path, classFile, facts),
    ]);
    this.#graph.add(path, classFile, facts, annotations);
  }

  // see readSharedFacts
  addSharedFacts(path: string, facts: ClassFacts): void {
    this.#add(matchSharedFacts(path, facts));
  }

  addUnfinished(): void {
    this.#add([unfinished('SCAN-003')]);
  }

  // incl. nested jars, loaders start those too
  addDescriptor(descriptor: Descriptor): void {
    this.#entryPoints.addDescriptor(descriptor);
  }

  // returns whether a rule matched
  addText(path: string, value: string): boolean {
    if (servicePath.test(path)) this.#entryPoints.addServices(path, value);
    const place = { method: null, offset: null };
    const matches = matchText(path, { value, hiding: null, ...place });
    for (const [word] of value.matchAll(/[A-Za-z0-9+/_-]{24,2000}={0,2}/g)) {
      const hidden = hiddenText(word);
      if (hidden) {
        const text = { value: hidden, hiding: 'base64', from: word, ...place } as const;
        matches.push(...matchText(path, text));
      }
    }
    this.#add(matches.map(inTextFile));
    if (isPackFile(path)) this.#add(matchPack(path, value));
    return matches.length > 0;
  }

  addManifest(path: string, attributes: ReadonlyMap<string, string>): void {
    this.#entryPoints.addManifest(attributes);
    this.#mainClass = (attributes.get('main-class') ?? '').trim().replaceAll('.', '/');
    this.#add(matchManifest(path, attributes));
  }

  async finish(descriptors: readonly Descriptor[], reading: Reading): Promise<Finding[]> {
    const { complete, intact, fileName, onProgress } = reading;
    if (!intact) this.#entryPoints.incomplete = true;
    const graph = new CallGraph(this.#graph, this.#entryPoints, this.#limits, onProgress);
    if (graph.incomplete) this.#add([unfinished('SCAN-004')]);
    if (complete) {
      this.#add(
        matchEntrypoints({
          descriptors,
          classes: this.#classes,
          hasModAnnotation: this.#hasModAnnotation,
        }),
      );
      this.#add(
        matchJar({
          ...{ fileName, descriptors, ownClasses: this.#ownClasses },
          hasModAnnotation: this.#hasModAnnotation,
          mainClass: this.#classes.has(this.#mainClass) ? this.#mainClass : null,
        }),
      );
    }
    const forServers =
      descriptors.length > 0 && descriptors.every(({ format }) => serverFormats.includes(format));
    const isPack = descriptors.some(({ format }) => format === 'mrpack');
    const hasList = descriptors.some(
      ({ format }) => format !== 'mrpack' && !serverFormats.includes(format),
    );
    this.#add(this.#undeclared.map((path) => matchUndeclared(path, hasList)));
    this.#add(matchPacked(this.#packed, [...this.#log.matches()]));
    const followed = await followSecrets([...this.#log.matches()], graph, this.#limits, reading);
    if (!followed.isComplete) this.#add([unfinished('SCAN-004')]);
    const chains = findChains([...this.#log.matches()], graph, onProgress, followed);
    if (complete && (descriptors.length > 0 || this.#hasModAnnotation)) {
      const matches = [...this.#log.matches()];
      this.#add(matchLoaderOnly(matches, chains, graph, this.#graph.classes));
    }
    const findings = [
      ...chains,
      ...this.#log.findings(isRule, {
        // normal for a server plugin, not for a client mod
        isExpected: ({ id, evidence: { path } }) =>
          (id === 'NET-003' && forServers) || (id === 'FILE-001' && isPack && !path.includes('!/')),
        isUnreached: (match) => isUnreached(match, graph),
      }),
    ];
    return findings
      .map(shorten)
      .sort((a, b) => severities.indexOf(a.severity) - severities.indexOf(b.severity));
  }

  // combined findings already have all their places
  places(): Map<string, RulePlaces> {
    return this.#log.places();
  }

  #add(matches: readonly Match[]): void {
    for (const match of matches) this.#log.add(match);
  }
}
