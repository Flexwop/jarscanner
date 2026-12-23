import type { ClassContext } from '../bytecode/decoders';
import type { ClassFile } from '../classfile/classFile';
import type { ClassFacts } from '../extract/classFacts';
import { excerpt } from '../extract/excerpt';
import { severities, shiftSeverity, type Evidence, type Finding } from '../findings';
import { noLabels, type Address, type Labels } from '../flow/labels';
import { readMethodFlow } from '../flow/methodFlow';
import { SecretFlow, type FlowLimits, type Leak } from '../flow/secretFlow';
import type { CallGraph } from '../graph/callGraph';
import type { RuleId } from './catalogue';
import { matchClass, matchCodeText, matchSharedFacts } from './classRules';
import type { Match } from './match';

export interface ReadClass {
  classFile: ClassFile;
  facts: ClassFacts;
  // see readSharedFacts
  shared: ClassFacts | null;
}

export interface SecretReading {
  // null if that isn't possible
  readClass: (path: string) => Promise<ReadClass | null>;
  // so the page doesn't think we hang
  onProgress: () => void;
}

export interface Followed {
  // at most one per rule
  findings: Finding[];
  // no limit was hit
  isComplete: boolean;
  // every secret was followed to its end and none is sent
  isSettled: boolean;
}

const secretRule = /^CRED-00[1-6]$/;
// Mojang and Microsoft get their own token back at every sign-in
const issuer =
  /^(?:https?:\/\/)?(?:[\w-]{1,63}\.){0,4}(?:mojang\.com|minecraft\.net|minecraftservices\.com|minecraft-services\.net|playfabapi\.com|xboxlive\.com|live\.com|microsoft\.com|microsoftonline\.com)(?::\d+)?(?:[/?#\p{Cc}]|$)/iu;
// needs a host, `https://` alone says nothing
const address =
  /^(?:https?|wss?):\/\/[^\s/\p{Cc}]|^(?:[\w-]{1,63}\.){1,8}[a-z]{2,24}(?:[:/]|$)|^\d{1,3}(?:\.\d{1,3}){3}(?:[:/]|$)/iu;

/** CHAIN-001 for a secret we could follow all the way out. */
export async function followSecrets(
  matches: readonly Match[],
  graph: CallGraph,
  limits: FlowLimits,
  { readClass, onProgress }: SecretReading,
): Promise<Followed> {
  const paths = new Set(
    matches.filter(({ id }) => secretRule.test(id)).map(({ evidence }) => evidence.path),
  );
  const sources = [...paths].filter((path) => path.endsWith('.class') || path.endsWith('.class/'));
  if (sources.length === 0 || graph.incomplete)
    return { findings: [], isComplete: true, isSettled: false };
  const flow = new SecretFlow(graph, graph.resolver, limits);
  const read = new Set<string>();
  let next = sources;
  while (next.length > 0) {
    for (const path of next) {
      read.add(path);
      const found = await readClass(path);
      if (found) addClass(flow, graph, path, found);
      else flow.incomplete = true;
    }
    flow.missing.clear();
    flow.run(onProgress);
    next = [...flow.missing].filter((path) => !read.has(path));
  }
  const findings = flow.leaks().flatMap((leak) => describeLeak(leak, graph));
  return {
    findings: (['CHAIN-001', 'CRED-007'] as const).flatMap((id) => worstOf(id, findings)),
    isComplete: !flow.incomplete,
    isSettled: !flow.incomplete && !flow.isLost && !findings.some(({ id }) => id === 'CHAIN-001'),
  };
}

function worstOf(id: RuleId, findings: readonly Finding[]): Finding[] {
  const same = findings.filter((finding) => finding.id === id);
  const [first] = severities.flatMap((severity) =>
    same.filter((finding) => finding.severity === severity),
  );
  return first ? [{ ...first, count: same.length }] : [];
}

function addClass(
  flow: SecretFlow,
  graph: CallGraph,
  path: string,
  { classFile, facts, shared }: ReadClass,
): void {
  const matches = [...matchClass(path, facts), ...(shared ? matchSharedFacts(path, shared) : [])];
  const secrets = new Map<string, Map<number, Labels>>();
  const addresses = new Map<string, Map<number, Labels>>();
  const add = (to: typeof secrets, { method, offset }: Evidence, labels: Labels) => {
    if (method === null || offset === null) return;
    const known = to.get(method) ?? new Map<number, Labels>();
    to.set(method, known);
    known.set(offset, (known.get(offset) ?? noLabels) | labels);
  };
  for (const { id, evidence } of matches) {
    if (!secretRule.test(id)) continue;
    add(secrets, evidence, flow.labels.secret({ rule: id, evidence }, evidence.kind === 'text'));
  }
  for (const text of [...facts.texts, ...(shared?.texts ?? [])]) {
    if (!address.test(text.value)) continue;
    const { method, offset, hiding, from } = text;
    const evidence: Evidence = {
      ...{ path, kind: 'text', found: text.value, method, offset, hiding },
      ...(from !== undefined && { from }),
    };
    add(
      addresses,
      evidence,
      flow.labels.address({ text: text.value, isIssuer: issuer.test(text.value), evidence }),
    );
  }
  const bootstraps = classFile.attributes.flatMap((attribute) =>
    attribute.kind === 'BootstrapMethods' ? attribute.methods : [],
  );
  const context: Pick<ClassContext, 'name' | 'pool' | 'bootstraps'> = {
    ...{ name: classFile.name, pool: classFile.pool, bootstraps },
  };
  for (const { name, descriptor, flags, attributes } of classFile.methods) {
    const method = name + descriptor;
    const id = graph.method(path, method);
    const code = attributes.find((attribute) => attribute.kind === 'Code');
    if (id === null || code?.kind !== 'Code') continue;
    const read = () => readMethodFlow(code, flags, descriptor, context);
    flow.addMethod(id, {
      ...{ path, method, read },
      secrets: secrets.get(method) ?? new Map(),
      addresses: addresses.get(method) ?? new Map(),
    });
  }
}

// null if it only goes back to the issuer
function describeLeak(
  { kind, secret, evidence, way, addresses, isUnsure, field }: Leak,
  graph: CallGraph,
): Finding[] {
  const isIssued = secret.rule === 'CRED-001' || secret.rule === 'CRED-002';
  const others = [...addresses].filter(({ isIssuer }) => !isIssued || !isIssuer);
  if (addresses.size > 0 && others.length === 0) return [];
  // no address in the file, the player may have to enter one
  const severity = others.length > 0 && !(isIssued && isUnsure) ? 'high' : 'medium';
  const unreached = graph.knowsReach && !graph.isReached(way[0] ?? -1);
  return [
    {
      ...{ id: kind === 'sent' ? 'CHAIN-001' : 'CRED-007', count: 1, link: 'flow' },
      severity: unreached ? shiftSeverity(severity, -1) : severity,
      evidence: [
        { ...secret.evidence, rule: secret.rule },
        ...(field ? [field] : []),
        {
          ...evidence,
          rule: kind === 'sent' ? 'NET-001' : 'EXEC-001',
          way: way.map((method) => graph.describe(method)),
        },
        ...others.slice(0, maxAddresses).map((other) => addressPart(other)),
      ],
      ...(unreached && { unreached }),
    },
  ];
}

const maxAddresses = 3;

// with the rule for the address, e.g. NET-003
function addressPart({ text, evidence }: Address): Evidence {
  const { hiding, method, offset } = evidence;
  const known = matchCodeText(evidence.path, { value: text, hiding, method, offset }, true)
    .map(({ id }) => id)
    .find((id) => /^NET-00[34589]$|^NET-006$/.test(id));
  return { ...evidence, found: excerpt(text), ...(known && { rule: known }) };
}
