import type { ClassContext } from '../bytecode/decoders';
import type { ClassFile } from '../classfile/classFile';
import type { ClassFacts, Reference } from '../extract/classFacts';
import type { Evidence } from '../findings';
import { readMethodFlow, type Call, type MethodFlow } from '../flow/methodFlow';
import { factOfCall } from './callRules';
import type { Match } from './match';

// Argument with the target of a write. A backup reads walked files too, so the source doesn't
// count.
const destination: Record<string, number> = {
  'java/nio/file/Files.copy': 1,
  'java/nio/file/Files.write': 0,
  'java/nio/file/Files.newOutputStream': 0,
  'java/nio/file/Files.newByteChannel': 0,
  'java/nio/channels/FileChannel.open': 0,
  'java/net/http/HttpResponse$BodyHandlers.ofFile': 0,
  'java/io/FileOutputStream.<init>': 1,
  'java/io/RandomAccessFile.<init>': 1,
};

const evidenceAt = (path: string, { owner, name, at }: Call, method: string): Evidence => ({
  ...{ path, kind: 'call', method, offset: at, hiding: null },
  found: `${owner.replaceAll('/', '.')}.${name}`,
});

/**
 * `writes-into-walk`: writes to a path that comes from the walk. An installer that only lists a
 * folder to delete old files doesn't match.
 */
export function matchSelfSpread(path: string, classFile: ClassFile, facts: ClassFacts): Match[] {
  const byMethod = new Map<string, { walks: boolean; writes: boolean }>();
  for (const reference of facts.references) {
    if (reference.method === null) continue;
    const fact = factOfCall(reference);
    if (fact !== 'walks' && fact !== 'writes') continue;
    const seen = byMethod.get(reference.method) ?? { walks: false, writes: false };
    seen[fact] = true;
    byMethod.set(reference.method, seen);
  }
  const candidates = [...byMethod].filter(([, { walks, writes }]) => walks && writes);
  if (candidates.length === 0) return [];
  const bootstraps = classFile.attributes.flatMap((attribute) =>
    attribute.kind === 'BootstrapMethods' ? attribute.methods : [],
  );
  const context: Pick<ClassContext, 'name' | 'pool' | 'bootstraps'> = {
    ...{ name: classFile.name, pool: classFile.pool, bootstraps },
  };
  const matches: Match[] = [];
  for (const [method] of candidates) {
    const sample = facts.references.find((reference) => reference.method === method);
    const found = classFile.methods.find((entry) => entry.name + entry.descriptor === method);
    const code = found?.attributes.find((attribute) => attribute.kind === 'Code');
    const flow =
      found && code?.kind === 'Code'
        ? readMethodFlow(code, found.flags, found.descriptor, context)
        : null;
    // can't be followed, so settle for both being in one method
    if (!flow) {
      if (sample) matches.push(fallback(path, method, sample));
      continue;
    }
    const write = writeFromWalk(flow);
    if (write)
      matches.push({
        id: 'writes-into-walk',
        severity: 'info',
        evidence: evidenceAt(path, write, method),
      });
  }
  return matches;
}

const fallback = (path: string, method: string, { owner, name, offset }: Reference): Match => ({
  ...{ id: 'writes-into-walk', severity: 'info' },
  evidence: {
    path,
    kind: 'call',
    method,
    offset,
    hiding: null,
    found: `${owner.replaceAll('/', '.')}.${name}`,
  },
});

function writeFromWalk({ calls }: MethodFlow): Call | null {
  const walked = new Set<number>();
  for (const call of calls)
    if (factOfCall(call) === 'walks' && call.result !== null) walked.add(call.result);
  if (walked.size === 0) return null;
  for (let changed = true; changed;) {
    changed = false;
    for (const call of calls) {
      if (call.result === null || walked.has(call.result)) continue;
      if (call.operands.some((operand) => operand.some((value) => walked.has(value)))) {
        walked.add(call.result);
        changed = true;
      }
    }
  }
  for (const call of calls) {
    if (factOfCall(call) !== 'writes') continue;
    const index = destination[`${call.owner}.${call.name}`];
    const operands = index === undefined ? call.operands : [call.operands[index] ?? []];
    if (operands.some((operand) => operand.some((value) => walked.has(value)))) return call;
  }
  return null;
}
