import type { EntryPoints } from './entryPoints';
import type { GraphClasses, GraphLimits } from './graphClasses';
import { Groups, IntList } from './intList';
import { Resolver } from './resolve';

export interface Connection {
  reached: boolean;
  ways: number[][];
}

/** one of the things that have to come together */
export interface Part {
  places: readonly number[];
  // static initialisers often keep texts for other classes
  isText: boolean;
}

interface Search {
  // calls to the nearest place, or -1
  distances: Int32Array;
  next: Int32Array;
}

const maxShownWay = 12;
const progressEvery = 10_000;

export class CallGraph {
  readonly #graph: GraphClasses;
  readonly #targetsOf: Groups;
  readonly #callersOf: Groups;
  readonly #methodsOf: Groups;
  readonly #nearTargets: Groups;
  readonly #allTargets: Groups;
  readonly #reached: Uint8Array;
  readonly resolver: Resolver;
  readonly #byPath: Map<string, ReadonlyMap<string, number>>;
  // false if a limit was hit or nothing says what starts the file
  readonly knowsReach: boolean;
  readonly incomplete: boolean;

  constructor(
    graph: GraphClasses,
    entryPoints: EntryPoints,
    limits: GraphLimits,
    onProgress: () => void = () => undefined,
  ) {
    this.#graph = graph;
    this.#byPath = new Map(graph.classes.map(({ path, methods }) => [path, methods]));
    const targets = graph.targets.length;
    this.#targetsOf = new Groups(graph.size, graph.callers, graph.called);
    this.#callersOf = new Groups(targets, graph.called, graph.callers);

    const resolver = new Resolver(graph, limits.graphSteps);
    this.resolver = resolver;
    const all = { targets: new IntList(), methods: new IntList() };
    const near = { targets: new IntList(), methods: new IntList() };
    let full = false;
    for (const [target, { owner, member }] of graph.targets.entries()) {
      if (resolver.stopped || full) break;
      if (target % progressEvery === 0) onProgress();
      const resolved = resolver.resolve(owner, member);
      full = all.targets.length + resolved.all.length > limits.graphCalls;
      if (full) break;
      for (const [list, methods] of [
        [all, resolved.all],
        [near, resolved.near],
      ] as const) {
        for (const method of methods) {
          list.targets.push(target);
          list.methods.push(method);
        }
      }
    }
    this.#methodsOf = new Groups(targets, all.targets, all.methods);
    this.#allTargets = new Groups(graph.size, all.methods, all.targets);
    this.#nearTargets = new Groups(graph.size, near.methods, near.targets);

    onProgress();
    const roots = entryPoints.roots(graph, resolver);
    this.incomplete = graph.incomplete || full || resolver.stopped;
    this.#reached = this.#reach(roots.methods);
    this.knowsReach =
      !this.incomplete && !entryPoints.incomplete && roots.saysStart && !this.#loadsUnknown();
  }

  method(path: string, name: string | null): number | null {
    return name === null ? null : (this.#byPath.get(path)?.get(name) ?? null);
  }

  isReached(method: number): boolean {
    return this.#reached[method] === 1;
  }

  // only near-certain calls
  callersOf(method: number): number[] {
    return [...this.#nearTargets.of(method)].flatMap((target) => [...this.#callersOf.of(target)]);
  }

  usersOf(owner: string, field: string): Int32Array {
    const target = this.#graph.target(owner, field);
    return target === undefined ? new Int32Array(0) : this.#callersOf.of(target);
  }

  pathOf(method: number): string {
    return this.#graph.classes[this.#graph.classOf.at(method)]?.path ?? '';
  }

  nameOf(method: number): string {
    return this.#graph.name(method);
  }

  // `com/example/A.run()V`
  describe(method: number): string {
    const owner = this.#graph.classes[this.#graph.classOf.at(method)]?.name ?? '';
    return `${owner}.${this.#graph.name(method)}`;
  }

  // Finds a method that reaches every part, preferring short ways and code that an entry point
  // reaches.
  connect(parts: readonly Part[], maxCalls: number, maxTotal = Infinity): Connection | null {
    const searches = parts.map((part) => this.#searchBack(part, maxCalls));
    let best: { method: number; length: number; reached: boolean } | null = null;
    for (let method = 0; method < this.#graph.size; method++) {
      let length = 0;
      for (const { distances } of searches) {
        const distance = distances[method] ?? -1;
        length = distance < 0 ? Infinity : length + distance;
      }
      if (length === Infinity || length > maxTotal) continue;
      const reached = this.isReached(method);
      if (!best || (reached === best.reached ? length < best.length : reached)) {
        best = { method, length, reached };
      }
    }
    if (!best) return null;
    const { method, reached } = best;
    return { reached, ways: searches.map((search) => this.#way(search, method)) };
  }

  #way({ distances, next }: Search, from: number): number[] {
    const way = [from];
    let at = from;
    while ((distances[at] ?? 0) > 0) {
      at = next[at] ?? at;
      way.push(at);
    }
    // only the ends are shown
    return way.length <= maxShownWay
      ? way
      : [...way.slice(0, maxShownWay / 2), ...way.slice(-maxShownWay / 2)];
  }

  #searchBack({ places, isText }: Part, maxCalls: number): Search {
    const { size, targets } = this.#graph;
    const targetsTo = maxCalls === Infinity ? this.#allTargets : this.#nearTargets;
    const distances = new Int32Array(size).fill(-1);
    const next = new Int32Array(size);
    const seenTargets = new Uint8Array(targets.length);
    const queue = new IntList();
    for (const place of places) {
      if (distances[place] !== -1) continue;
      distances[place] = 0;
      queue.push(place);
    }
    for (let i = 0; i < queue.length; i++) {
      const method = queue.at(i);
      const distance = (distances[method] ?? 0) + 1;
      if (distance > maxCalls) break;
      // nearly every method triggers some <clinit>, that would connect everything
      const isInitialiser = this.#graph.name(method) === '<clinit>()V';
      if (isInitialiser && maxCalls !== Infinity && !(isText && distance === 1)) continue;
      for (const target of targetsTo.of(method)) {
        if (seenTargets[target]) continue;
        seenTargets[target] = 1;
        for (const caller of this.#callersOf.of(target)) {
          if (distances[caller] !== -1) continue;
          distances[caller] = distance;
          next[caller] = method;
          queue.push(caller);
        }
      }
    }
    return { distances, next };
  }

  #reach(roots: readonly number[]): Uint8Array {
    const reached = new Uint8Array(this.#graph.size);
    const seenTargets = new Uint8Array(this.#graph.targets.length);
    const queue = new IntList();
    const visit = (method: number) => {
      if (reached[method]) return;
      reached[method] = 1;
      queue.push(method);
    };
    roots.forEach(visit);
    for (let i = 0; i < queue.length; i++) {
      for (const target of this.#targetsOf.of(queue.at(i))) {
        if (seenTargets[target]) continue;
        seenTargets[target] = 1;
        this.#methodsOf.of(target).forEach(visit);
      }
    }
    return reached;
  }

  // incl. classes that aren't in the jar
  *owners(): Generator<string> {
    for (const { owner } of this.#graph.targets) yield owner;
  }

  *reachedOwners(): Generator<string> {
    for (const [target, { owner }] of this.#graph.targets.entries()) {
      if (this.#callersOf.of(target).some((caller) => this.isReached(caller))) yield owner;
    }
  }

  // could load any class
  #loadsUnknown(): boolean {
    for (const method of this.#graph.loadsUnknown) if (this.isReached(method)) return true;
    return false;
  }
}
