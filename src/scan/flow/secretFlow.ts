import type { Evidence } from '../findings';
import type { CallGraph } from '../graph/callGraph';
import type { Resolver } from '../graph/resolve';
import { LabelTable, noLabels, parameter, type Address, type Labels, type Secret } from './labels';
import type { Call, FieldUse, MethodFlow } from './methodFlow';
import { callOutside, isLibrary } from './outside';

export interface FlowMethod {
  path: string;
  method: string;
  // null if it can't be worked out
  read: () => MethodFlow | null;
  secrets: ReadonlyMap<number, Labels>;
  addresses: ReadonlyMap<number, Labels>;
}

export interface Leak {
  secret: Secret;
  // started: part of a command
  kind: 'sent' | 'started';
  evidence: Evidence;
  method: number;
  addresses: ReadonlySet<Address>;
  // one of several addresses is the issuer's, can't tell which one is used
  isUnsure: boolean;
  // methods it was passed through
  way: number[];
  field: Evidence | null;
}

export interface FlowLimits {
  flowSteps: number;
  // per method and kind of value
  flowVisits: number;
}

const maxDepth = 12;
const maxRounds = 24;
const maxRoots = 2000;
const holdsAddress =
  /^L(?:java\/lang\/String|java\/net\/\w+|java\/io\/\w*(?:Stream|Writer)|.*(?:Url|Uri|Request|Builder));$/;

interface Visit {
  result: Labels;
  params: Labels[];
}

interface Keep {
  labels: Labels;
  evidence: Evidence | null;
}

/**
 * Follows secrets through variables, concatenation, fields, arguments and results.
 * Methods are visited once per kind of value, so a helper that sends one thing to Mojang and
 * another elsewhere doesn't mix them up.
 */
export class SecretFlow {
  readonly labels = new LabelTable();
  // classes needed next, the caller reads them and calls `run` again
  readonly missing = new Set<string>();
  incomplete = false;
  // went somewhere we can't follow, e.g. a file
  isLost = false;
  readonly #methods = new Map<number, FlowMethod & { flow?: MethodFlow | null }>();
  readonly #graph: CallGraph;
  readonly #resolver: Resolver;
  readonly #roots = new Set<number>();
  readonly #fields = new Map<string, Keep>();
  // methods that return a secret or pass one on
  readonly #givers = new Set<string>();
  // fields with an unknown address, their writers are checked too
  readonly #wanted = new Set<string>();
  readonly #lambdas = new Map<string, { call: Call; kept: Labels[] }>();
  readonly #visits = new Map<string, Visit>();
  readonly #leaks = new Map<string, Leak & { isOpen: boolean }>();
  readonly #way: number[] = [];
  #steps: number;
  #left: number;
  #changed = false;
  #onProgress: () => void = () => undefined;

  constructor(graph: CallGraph, resolver: Resolver, limits: FlowLimits) {
    this.#graph = graph;
    this.#resolver = resolver;
    this.#steps = limits.flowSteps;
    this.#left = limits.flowVisits;
  }

  addMethod(id: number, method: FlowMethod): void {
    this.#methods.set(id, method);
    if (method.secrets.size > 0) this.#roots.add(id);
  }

  // stops when nothing is new or classes are missing
  run(onProgress: () => void): void {
    this.#onProgress = onProgress;
    for (let round = 0; ; round++) {
      this.#changed = false;
      this.#visits.clear();
      this.#leaks.clear();
      for (const root of this.#roots) {
        this.#visitRoot(root);
        if (this.incomplete) return;
      }
      if (this.missing.size > 0 || !this.#changed) return;
      if (round >= maxRounds) {
        this.incomplete = true;
        return;
      }
    }
  }

  leaks(): Leak[] {
    return [...this.#leaks.values()].filter(
      ({ addresses, isOpen }) => addresses.size > 0 || isOpen,
    );
  }

  #visitRoot(root: number): void {
    const method = this.#need(root);
    if (!method) return;
    const given = method.flow.params.map(() => parameter);
    const { result, params } = this.#visit(root, given) ?? { result: noLabels, params: [] };
    // the caller has the secret now
    let gives = result & this.labels.secretMask;
    for (const labels of params) gives |= labels & this.labels.secretMask;
    if (gives === noLabels) return;
    if (!this.#givers.has(method.method)) {
      this.#givers.add(method.method);
      this.#changed = true;
    }
    this.#addCallers(root);
  }

  #addCallers(method: number): void {
    for (const caller of this.#graph.callersOf(method)) this.#addRoot(caller);
  }

  #addRoot(method: number): void {
    if (this.#roots.has(method)) return;
    if (this.#roots.size >= maxRoots) {
      this.incomplete = true;
      return;
    }
    this.#roots.add(method);
    this.#changed = true;
  }

  #need(id: number): (FlowMethod & { flow: MethodFlow }) | null {
    const known = this.#methods.get(id);
    if (known) {
      if (known.flow === undefined) known.flow = known.read();
      const { flow } = known;
      this.isLost ||= flow === null;
      return flow && { ...known, flow };
    }
    this.missing.add(this.#graph.pathOf(id));
    return null;
  }

  #visit(id: number, given: readonly Labels[]): Visit | null {
    const method = this.#need(id);
    if (!method || this.incomplete) return null;
    const key = `${id} ${given.join(' ')}`;
    const known = this.#visits.get(key);
    // may be incomplete if the method is recursive
    if (known) return known;
    if (this.#way.length >= maxDepth) {
      this.isLost = true;
      return null;
    }
    this.#left -= 1;
    const visit: Visit = { result: noLabels, params: [...given] };
    this.#visits.set(key, visit);
    this.#way.push(id);
    this.#follow(method, visit, given);
    this.#way.pop();
    return visit;
  }

  #follow(
    { path, method, flow, secrets, addresses }: FlowMethod & { flow: MethodFlow },
    visit: Visit,
    given: readonly Labels[],
  ) {
    const values = new Array<bigint>(flow.values).fill(noLabels);
    let changed = true;
    const give = (slot: readonly number[], labels: Labels) => {
      for (const value of slot) {
        const before = values[value] ?? noLabels;
        if ((before | labels) === before) continue;
        values[value] = before | labels;
        changed = true;
      }
    };
    const read = (slot: readonly number[]) => {
      let labels = noLabels;
      for (const value of slot) labels |= values[value] ?? noLabels;
      return labels;
    };
    const labelsAt = (at: number) =>
      (secrets.get(at) ?? noLabels) | (addresses.get(at) ?? noLabels);
    const placeAt = (at: number, owner: string, name: string): Evidence => ({
      ...{ path, kind: 'call', method, offset: at, hiding: null },
      found: `${owner.replaceAll('/', '.')}.${name}`,
    });

    flow.params.forEach((param, i) => give([param], given[i] ?? noLabels));
    for (const [at, value] of flow.constants) give([value], labelsAt(at));
    while (changed && !this.incomplete) {
      changed = false;
      this.#onProgress();
      this.#steps -= flow.calls.length + flow.fields.length + flow.stored.length + 1;
      if (this.#steps < 0 || this.#left < 0) this.incomplete = true;
      for (const [item, array] of flow.stored) give(array, read(item));
      for (const use of flow.fields) {
        const place = placeAt(use.at, use.owner, use.name);
        const labels = this.#useField(use, use.value && read(use.value), place);
        give([use.result], labels | labelsAt(use.at));
        // whoever has the object can read it, e.g. as JSON
        if (use.value) give(use.object, this.labels.held(read(use.value)));
        else {
          // e.g. added to a list in that field
          const added = read([use.result]) & this.labels.secretMask & ~(labels | labelsAt(use.at));
          if (added !== noLabels) this.#useField(use, added, place);
        }
      }
      for (const call of flow.calls) {
        const operands = call.operands.map(read);
        const place = () => placeAt(call.at, call.owner, call.name);
        const effect = call.lambda
          ? {
              result: this.#makeLambda(`${path} ${method} ${call.at}`, call, operands),
              object: noLabels,
            }
          : this.#call(call, operands, place);
        const own = labelsAt(call.at);
        if (call.result !== null) give([call.result], effect.result | own);
        const [object] = call.operands;
        // a built text has the offset of its constructor
        if (object && !call.isStatic)
          give(object, effect.object | (call.name === '<init>' ? own : noLabels));
        effect.params?.forEach((labels, i) => {
          const given = call.operands[i];
          if (given) give(given, labels & (this.labels.secretMask | this.labels.holderMask));
        });
      }
    }
    visit.result = read(flow.returned);
    visit.params = flow.params.map((param) => values[param] ?? noLabels);
  }

  #call(
    call: Call,
    operands: readonly Labels[],
    place: () => Evidence,
  ): { result: Labels; object: Labels; params?: Labels[] } {
    const isUseful =
      operands.some((labels) => labels !== noLabels) ||
      /\)[L[]/.test(call.descriptor) ||
      this.#givers.has(call.name + call.descriptor);
    if (!isUseful) return { result: noLabels, object: noLabels };
    const inside = isLibrary(call.owner) ? [] : this.#resolve(call);
    if (inside.length > 0) {
      let result = noLabels;
      const params: Labels[] = operands.map(() => noLabels);
      for (const target of inside) {
        const visit = this.#visit(target, operands);
        if (!visit) continue;
        result |= visit.result;
        visit.params.forEach((labels, i) => {
          params[i] = (params[i] ?? noLabels) | labels;
        });
      }
      return { result: result & ~parameter, object: noLabels, params };
    }
    const effect = callOutside(call, operands, this.labels);
    if (effect.sent !== noLabels) this.#addLeak('sent', effect.sent, operands, place());
    if (effect.started !== noLabels) {
      this.#addLeak('started', effect.started, [], place());
    }
    this.isLost ||= effect.isLost;
    return { ...effect, result: effect.result | this.#runLambdas(operands) };
  }

  #resolve({ owner, name, descriptor }: Call): number[] {
    return this.#resolver
      .resolve(owner, name + descriptor)
      .near.filter((method) => this.#graph.nameOf(method) === name + descriptor);
  }

  #makeLambda(key: string, call: Call, operands: readonly Labels[]): Labels {
    const known = this.#lambdas.get(key);
    const kept = operands.map((labels, i) => labels | (known?.kept[i] ?? noLabels));
    if (!known || kept.some((labels, i) => labels !== known.kept[i])) {
      this.#lambdas.set(key, { call, kept });
      this.#changed ||= known !== undefined;
    }
    // not what it captured, only its method knows what happens with that
    return this.labels.lambda(key);
  }

  // unknown code may call the lambda with anything it has
  #runLambdas(operands: readonly Labels[]): Labels {
    let all = noLabels;
    for (const labels of operands) all |= labels;
    let result = noLabels;
    if ((all & this.labels.lambdaMask) === noLabels) return result;
    const rest = all & ~this.labels.lambdaMask;
    for (const key of this.labels.lambdasIn(all)) {
      const made = this.#lambdas.get(key);
      if (!made?.call.lambda) continue;
      const { owner, name, descriptor } = made.call.lambda;
      const target = { ...made.call, owner, name, descriptor };
      const inside = this.#resolve(target);
      if (inside.length === 0) for (const labels of made.kept) result |= labels;
      for (const method of inside) {
        const count = this.#need(method)?.flow.params.length ?? 0;
        const given = Array.from({ length: count }, (_, i) => made.kept[i] ?? rest);
        result |= (this.#visit(method, given)?.result ?? noLabels) & ~parameter;
      }
    }
    return result;
  }

  #useField({ owner, name, descriptor }: FieldUse, value: Labels | null, place: Evidence): Labels {
    const key = `${owner}.${name}`;
    const known = this.#fields.get(key) ?? { labels: noLabels, evidence: null };
    if (value === null) {
      const isAsked = this.#wanted.has(key) || !holdsAddress.test(descriptor);
      return isAsked
        ? known.labels
        : known.labels | this.labels.field({ key, owner, member: name + descriptor });
    }
    const isUnknown = (value & parameter) !== noLabels && this.#wanted.has(key);
    // the constructor's caller knows what went into the field
    if (isUnknown) this.#addCallers(this.#way[0] ?? -1);
    const labels = known.labels | (value & ~parameter);
    if (labels === known.labels) return labels;
    const isNew = (labels & ~known.labels & this.labels.secretMask) !== noLabels;
    this.#fields.set(key, { labels, evidence: known.evidence ?? (isNew ? place : null) });
    this.#changed = true;
    if (isNew) {
      for (const user of this.#graph.usersOf(owner, name + descriptor)) this.#addRoot(user);
    }
    return labels;
  }

  #askFields(labels: Labels): void {
    for (const { key, owner, member } of this.labels.fieldsIn(labels)) {
      if (this.#wanted.has(key)) continue;
      this.#wanted.add(key);
      this.#changed = true;
      for (const user of this.#graph.usersOf(owner, member)) this.#addRoot(user);
    }
  }

  #addLeak(
    kind: Leak['kind'],
    sent: Labels,
    operands: readonly Labels[],
    evidence: Evidence,
  ): void {
    const method = this.#way.at(-1) ?? -1;
    const addresses = this.labels.targetsIn(sent);
    const isMixed =
      addresses.some(({ isIssuer }) => isIssuer) && addresses.some(({ isIssuer }) => !isIssuer);
    let all = noLabels;
    for (const labels of operands) all |= labels;
    // the address is a parameter, so ask the callers
    const root = this.#way[0] ?? -1;
    const hasCallers = (all & parameter) !== noLabels && this.#graph.callersOf(root).length > 0;
    if (addresses.length === 0 && hasCallers) this.#addCallers(root);
    if (addresses.length === 0) this.#askFields(all);
    for (const secret of this.labels.secretsIn(sent)) {
      const key = JSON.stringify([evidence.path, evidence.method, evidence.offset, secret]);
      const known = this.#leaks.get(key);
      const kept = [...this.#fields.values()].find(
        (field) => field.evidence && this.labels.secretsIn(field.labels).includes(secret),
      );
      this.#leaks.set(key, {
        ...{ kind, secret, evidence, method, field: kept?.evidence ?? null },
        way: known && known.addresses.size > 0 ? known.way : [...this.#way],
        addresses: new Set([...(known?.addresses ?? []), ...addresses]),
        isUnsure: isMixed && (known?.isUnsure ?? true),
        isOpen: (known?.isOpen ?? false) || (addresses.length === 0 && !hasCallers),
      });
    }
  }
}
