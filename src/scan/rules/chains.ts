import type { CallGraph, Connection } from '../graph/callGraph';
import {
  isWorse,
  severities,
  shiftSeverity,
  type Evidence,
  type Finding,
  type Severity,
} from '../findings';
import type { RuleId } from './catalogue';
import type { Followed } from './secretRules';
import { classUnit, folderOf, type FactId, type Match } from './match';

interface Chain {
  id: RuleId;
  // one of each group is needed
  parts: readonly (readonly FactId[])[];
  severity: Severity;
  // High if one of these is there too
  highWith?: readonly FactId[];
  // between a common method and each part
  maxCalls: number;
  // to all parts together
  maxTotal?: number;
  // how close the parts have to be if calls can't be followed, null: no match then
  scope: 'file' | 'package' | 'class' | null;
  // enough even without a common method
  closeIsEnough?: boolean;
  // severity if the secret was followed and isn't sent, null: no match
  ifFollowed?: Severity | null;
}

const accounts = [
  'CRED-002',
  'CRED-003',
  'CRED-004',
  'CRED-005',
  'CRED-006',
  'CRED-009',
  'CRED-010',
  'CRED-012',
  'CRED-015',
  'CRED-016',
  ...(['CRED-021', 'CRED-025', 'CRED-026', 'CRED-027', 'CRED-028', 'CRED-032'] as const),
] as const;
const autostart = [
  ...(['PERSIST-001', 'PERSIST-002', 'PERSIST-003', 'PERSIST-004'] as const),
  'PERSIST-010',
  'PERSIST-011',
  'PERSIST-012',
  'PERSIST-014',
  'PERSIST-021',
] as const;
const addresses = ['NET-005', 'NET-006', 'NET-008', 'NET-009', 'NET-013'] as const;
const loaders = ['LOAD-001', 'url-loader', 'LOAD-002'] as const;

const chains: readonly Chain[] = [
  {
    ...{ id: 'CHAIN-001', severity: 'high', maxCalls: Infinity, scope: 'file' },
    parts: [accounts, ['NET-003', 'NET-004', 'NET-001']],
  },
  // cape and skin mods sign in with the token too
  {
    ...{ id: 'CHAIN-001', severity: 'high', maxCalls: 4, maxTotal: 6, scope: 'class' },
    parts: [['takes-token'], ['NET-003', 'NET-004', 'NET-015', ...addresses, 'hidden-name']],
    ifFollowed: 'medium',
  },
  {
    ...{ id: 'CHAIN-001', severity: 'medium', maxCalls: 3, maxTotal: 7, scope: null },
    ifFollowed: null,
    parts: [['takes-token'], ['web-address', 'NET-012'], ['connects']],
    highWith: ['NET-011'],
  },
  {
    ...{ id: 'CHAIN-002', severity: 'high', maxCalls: 2, maxTotal: 2, scope: 'package' },
    parts: [addresses, loaders],
  },
  {
    ...{ id: 'CHAIN-002', severity: 'high', maxCalls: 4, maxTotal: 6, scope: null },
    parts: [addresses, ['connects'], loaders],
  },
  {
    ...{ id: 'CHAIN-002', severity: 'medium', maxCalls: 3, maxTotal: 7, scope: null },
    parts: [['web-address', 'NET-012'], ['connects'], loaders],
    highWith: ['hidden-name', 'NET-011'],
  },
  {
    ...{ id: 'CHAIN-003', severity: 'medium', maxCalls: 3, scope: 'class' },
    parts: [['connects'], ['writes'], ['program-name'], ['EXEC-001']],
    // updaters have a normal address and don't hide it
    highWith: [...addresses, 'hidden-name', 'NET-011'],
  },
  // fractureiser: writes itself into every jar it finds
  {
    ...{ id: 'FS-002', severity: 'medium', maxCalls: 1, maxTotal: 3, scope: null },
    parts: [['walks'], ['jar-name'], ['opens-archive', 'reads-archive'], ['writes-archive']],
  },
  {
    ...{ id: 'FS-002', severity: 'low', maxCalls: 3, maxTotal: 6, scope: 'class' },
    parts: [['walks'], ['jar-name'], ['writes-archive']],
  },
  {
    ...{ id: 'FS-003', severity: 'medium', maxCalls: 3, maxTotal: 8, scope: null },
    parts: [['own-jar'], ['launcher-folder'], ['writes-into-walk']],
  },
  // single folder, like an installer
  {
    ...{ id: 'FS-003', severity: 'low', maxCalls: 3, maxTotal: 6, scope: null },
    parts: [['own-jar'], ['launcher-folder'], ['writes']],
  },
  // has to be close, help texts have such lines too
  {
    ...{ id: 'GAME-001', severity: 'high', maxCalls: 2, maxTotal: 2, scope: null },
    parts: [['gives-away'], ['sends-command']],
  },
  {
    ...{ id: 'BACK-001', severity: 'medium', maxCalls: 3, maxTotal: 4, scope: null },
    parts: [['player-event'], ['gives-operator']],
    highWith: ['chat-secret', 'fixed-name'],
  },
  {
    ...{ id: 'BACK-002', severity: 'medium', maxCalls: 3, maxTotal: 4, scope: null },
    parts: [['chat-secret'], ['console-command', 'EXEC-001']],
  },
  // same with a hidden trigger. Has to be one method, plugins often run a fixed command elsewhere.
  {
    ...{ id: 'BACK-002', severity: 'medium', maxCalls: 0, maxTotal: 1, scope: null },
    parts: [['chat-handler'], ['console-command']],
  },
  {
    ...{ id: 'LOAD-008', severity: 'medium', maxCalls: 3, maxTotal: 7, scope: 'class' },
    parts: [['connects'], ['writes'], ['loads-plugin']],
    // Solar keeps the server from logging that a plugin was added
    highWith: [...addresses, 'hidden-name', 'NET-011', 'silences-log'],
  },
  {
    ...{ id: 'LOAD-009', severity: 'medium', maxCalls: 3, maxTotal: 6, scope: 'class' },
    parts: [['web-address', 'NET-012', ...addresses], ['connects'], ['runs-script']],
    highWith: [...addresses, 'hidden-name', 'NET-011'],
  },
  // Triton, before it checked who sent the message
  {
    ...{ id: 'BACK-003', severity: 'low', maxCalls: 3, maxTotal: 4, scope: null },
    parts: [['plugin-message'], ['console-command', 'gives-operator', 'EXEC-001']],
  },
  {
    ...{ id: 'BACK-004', severity: 'low', maxCalls: 1, maxTotal: 1, scope: null },
    parts: [['connects'], ['console-command']],
  },
  // SilentNet and WeedHack go on in a Java process of their own
  {
    ...{ id: 'EXEC-011', severity: 'low', maxCalls: 1, maxTotal: 2, scope: null },
    parts: [['own-jar'], ['java-program'], ['EXEC-001']],
  },
  // fractureiser: copied addresses
  {
    ...{ id: 'SPY-005', severity: 'high', maxCalls: 3, maxTotal: 6, scope: 'class' },
    parts: [['SPY-001'], ['sets-clipboard'], ['wallet-address']],
  },
  {
    ...{ id: 'DESER-001', severity: 'low', maxCalls: 1, maxTotal: 2, scope: null },
    parts: [['reads-packet'], ['reads-objects']],
  },
  {
    ...{ id: 'LOAD-006', severity: 'medium', maxCalls: 3, scope: 'class', closeIsEnough: true },
    parts: [['reads-pixels'], ['defines']],
  },
  // fills itself in the constructor, Java asks for classes later
  {
    ...{ id: 'LOAD-003', severity: 'medium', maxCalls: 3, scope: 'class', closeIsEnough: true },
    parts: [['memory-archive'], ['defines']],
    highWith: [...addresses, 'hidden-name'],
  },
  {
    ...{ id: 'LOAD-005', severity: 'low', maxCalls: 3, maxTotal: 6, scope: 'class' },
    parts: [['writes'], ['jar-name'], ['url-loader']],
    highWith: ['hidden-name'],
  },
  {
    ...{ id: 'LOAD-010', severity: 'low', maxCalls: 3, maxTotal: 7, scope: null },
    // without an address, it only unpacks a library of its own
    parts: [['web-address', 'NET-012', ...addresses], ['connects'], ['writes'], ['NATIVE-001']],
    highWith: [...addresses, 'hidden-name'],
  },
  {
    ...{ id: 'LOAD-011', severity: 'medium', maxCalls: 3, maxTotal: 4, scope: null },
    parts: [['uses-cipher'], ['defines']],
  },
  // Sayler: writes back to the files it walks through
  {
    ...{ id: 'CHAIN-010', severity: 'medium', maxCalls: 1, maxTotal: 1, scope: null },
    parts: [['writes-into-walk'], ['uses-cipher', 'encrypts']],
  },
  {
    ...{ id: 'CHAIN-005', severity: 'high', maxCalls: Infinity, scope: 'file' },
    parts: [autostart, ['EXEC-001']],
  },
  // the command is a text, the start of it is next to it
  {
    ...{ id: 'CHAIN-008', severity: 'high', maxCalls: 1, scope: 'class', closeIsEnough: true },
    parts: [['EXEC-004'], ['EXEC-001']],
  },
  // reverse shell: what arrives is typed into a command line
  {
    ...{ id: 'CHAIN-009', severity: 'high', maxCalls: 1, scope: 'class', closeIsEnough: true },
    parts: [['opens-socket'], ['feeds-process'], ['EXEC-002']],
  },
  // accepts any certificate and bypasses the system's DNS
  {
    ...{
      id: 'NET-014',
      severity: 'medium',
      maxCalls: Infinity,
      scope: 'file',
      closeIsEnough: true,
    },
    parts: [['NET-011'], ['NET-012']],
  },
];

const scopes: Record<NonNullable<Chain['scope']>, (path: string) => string> = {
  file: () => '',
  package: folderOf,
  class: classUnit,
};

const maxPlaces = 5;

export function findChains(
  matches: readonly Match[],
  graph: CallGraph,
  onProgress: () => void = () => undefined,
  followed: Pick<Followed, 'findings' | 'isSettled'> = { findings: [], isSettled: false },
): Finding[] {
  const found = new Map(followed.findings.map((finding) => [finding.id as RuleId, finding]));
  for (const { ifFollowed, ...rest } of chains) {
    if (followed.isSettled && ifFollowed === null) continue;
    const severity = (followed.isSettled && ifFollowed) || rest.severity;
    const chain: Chain = { ...rest, severity };
    onProgress();
    const finding = byCalls(chain, matches, graph) ?? byPlace(chain, matches, graph);
    const known = found.get(chain.id);
    if (finding && (!known || isWorse(finding.severity, known.severity))) {
      found.set(chain.id, finding);
    }
  }
  const all = [...found.values(), ...hiddenMatches(matches, graph), ...nativeStart(matches)];
  const watched = whenWatched(matches, all, graph);
  return watched ? [...all, watched] : all;
}

// CHAIN-004: looks for analysis tools and leads to something serious
function whenWatched(
  matches: readonly Match[],
  combined: readonly Finding[],
  graph: CallGraph,
): Finding | null {
  const checks = matches.filter(({ id }) => id === 'DEF-002');
  if (checks.length === 0) return null;
  const others = [
    ...matches,
    ...combined.flatMap(({ id, severity, evidence }) =>
      evidence.map((place) => ({ id: id as RuleId, severity, evidence: place })),
    ),
  ].filter(
    ({ id, severity }) =>
      id !== 'DEF-002' && /^[A-Z]/.test(id) && (severity === 'medium' || severity === 'high'),
  );
  const chain: Chain = {
    ...{ id: 'CHAIN-004', severity: 'high', maxCalls: Infinity, scope: 'file' },
    parts: [['DEF-002'], [...new Set(others.map(({ id }) => id))]],
  };
  const parts = [...checks, ...others];
  return byCalls(chain, parts, graph) ?? byPlace(chain, parts, graph);
}

// CHAIN-007: the entry point is native, and the jar brings a library
function nativeStart(matches: readonly Match[]): Finding[] {
  const start = matches.find(({ id, severity }) => id === 'NATIVE-002' && severity === 'medium');
  const library = matches.find(({ id }) => /^NATIVE-00[345]$/.test(id));
  if (!start || !library) return [];
  const evidence = [start, library].map(asPart);
  return [{ id: 'CHAIN-007', severity: 'high', count: 1, evidence }];
}

const methodOf = ({ evidence: { path, method } }: Match, graph: CallGraph) =>
  graph.method(path, method);

function byCalls(chain: Chain, matches: readonly Match[], graph: CallGraph): Finding | null {
  const { id, parts, highWith, maxCalls, maxTotal } = chain;
  if (graph.incomplete) return null;
  const located = parts.map((part) => locate(part, matches, graph));
  if (located.some((places) => places.size === 0)) return null;
  const extra = highWith ? locate(highWith, matches, graph) : new Map<number, Match>();
  const connect = (groups: Map<number, Match>[]) =>
    graph.connect(
      groups.map((places) => ({
        places: [...places.keys()],
        isText: [...places.values()].every(({ evidence }) => evidence.kind === 'text'),
      })),
      maxCalls,
      maxTotal,
    );
  const worse = extra.size > 0 ? connect([...located, extra]) : null;
  const connection = worse ?? connect(located);
  if (!connection) return null;
  const groups = worse ? [...located, extra] : located;
  const severity = worse ? 'high' : chain.severity;
  const unreached = graph.knowsReach && !connection.reached;
  return {
    ...{ id, severity: unreached ? shiftSeverity(severity, -1) : severity, count: 1 },
    evidence: groups.flatMap((places, i) => asWay(places, connection, i, graph)),
    ...(unreached && { unreached }),
    link: 'calls',
  };
}

// GitHub files, many update checks read those
const isOrdinaryAddress = ({ id, severity }: Match) =>
  id === 'NET-005' && (severity === 'low' || severity === 'info');

function locate(part: readonly FactId[], matches: readonly Match[], graph: CallGraph) {
  const places = new Map<number, Match>();
  for (const match of matches) {
    if (!part.includes(match.id) || isOrdinaryAddress(match)) continue;
    const method = methodOf(match, graph);
    if (method !== null && !places.has(method)) places.set(method, match);
  }
  return places;
}

function asWay(
  places: ReadonlyMap<number, Match>,
  { ways }: Connection,
  part: number,
  graph: CallGraph,
): Evidence[] {
  const way = ways[part] ?? [];
  const match = places.get(way.at(-1) ?? -1);
  if (!match) return [];
  return [{ ...asPart(match), way: way.map((method) => graph.describe(method)) }];
}

// Weaker evidence. If calls can be followed, it only counts when a part isn't in a method, e.g. an
// address in a settings file.
function byPlace(chain: Chain, matches: readonly Match[], graph: CallGraph): Finding | null {
  const { id, parts, highWith, scope, closeIsEnough } = chain;
  if (scope === null) return null;
  const places = new Map<string, Map<FactId, Match>>();
  const needed = new Set<FactId>([...parts.flat(), ...(highWith ?? [])]);
  for (const match of matches) {
    if (!needed.has(match.id) || isOrdinaryAddress(match)) continue;
    const place = scopes[scope](match.evidence.path);
    const facts = places.get(place) ?? new Map<FactId, Match>();
    places.set(place, facts);
    const known = facts.get(match.id);
    // keep the one outside a method, it's why we're here
    if (!known || (methodOf(known, graph) !== null && methodOf(match, graph) === null)) {
      facts.set(match.id, match);
    }
  }
  const followed = graph.knowsReach;
  const complete = [...places.values()].flatMap((facts) => {
    const first = (part: readonly FactId[]) => part.map((fact) => facts.get(fact)).find(Boolean);
    const examples = parts.map(first);
    if (!examples.every((match) => match !== undefined)) return [];
    if (followed && !closeIsEnough && examples.every((match) => methodOf(match, graph) !== null))
      return [];
    const worse = highWith && first(highWith);
    return [
      {
        severity: worse ? ('high' as const) : chain.severity,
        examples: worse ? [...examples, worse] : examples,
      },
    ];
  });
  complete.sort((a, b) => severities.indexOf(a.severity) - severities.indexOf(b.severity));
  if (!complete[0]) return null;
  const evidence = complete.slice(0, maxPlaces).flatMap(({ examples }) => examples.map(asPart));
  const { severity } = complete[0];
  return { id, severity, count: complete.length, evidence, link: 'place' };
}

// say that something was hidden, not what
const hidingItself: readonly FactId[] = [
  ...(['OBF-001', 'OBF-002', 'OBF-003', 'LOAD-004', 'REFL-001', 'program-name'] as const),
  'url-loader',
];

// CHAIN-006
function hiddenMatches(matches: readonly Match[], graph: CallGraph): Finding[] {
  const hidden = matches.filter(
    ({ id, evidence, severity }) =>
      evidence.hiding !== null &&
      evidence.hiding !== 'pieces' &&
      !hidingItself.includes(id) &&
      (severity === 'medium' || severity === 'high'),
  );
  if (hidden.length === 0) return [];
  const reached = hidden.filter((match) => !isUnreached(match, graph));
  const unreached = reached.length === 0;
  const evidence = [...reached, ...hidden.filter((match) => !reached.includes(match))]
    .slice(0, 20)
    .map(asPart);
  const severity = unreached ? 'medium' : 'high';
  return [
    { id: 'CHAIN-006', severity, count: hidden.length, evidence, ...(unreached && { unreached }) },
  ];
}

export function isUnreached(match: Match, graph: CallGraph): boolean {
  const method = methodOf(match, graph);
  return graph.knowsReach && method !== null && !graph.isReached(method);
}

const ruleOf: Partial<Record<FactId, RuleId>> = {
  connects: 'NET-001',
  'takes-token': 'CRED-001',
  'url-loader': 'LOAD-002',
  defines: 'LOAD-002',
};

function asPart({ id, evidence }: Match): Evidence {
  const rule = /^[A-Z]/.test(id) ? id : ruleOf[id];
  return rule ? { ...evidence, rule } : evidence;
}
