import { remember } from "../collections";
import { ANY, children, isVariable, placed, sequence, stepCount, steps, type List, type Node, type Rep, type Repeat, type Sig, type Step } from "./ast";
import { fold } from "./fold";
import { parse } from "./parse";
import { print } from "./print";
import { trace } from "./trace";

export type Hit = { text: string; steps: number[] };

type Parsable = string | Node;

type Pool = { node: Node; lo: number; hi: number | null };

type Binding = Map<string, string>;

const NOTHING: Node[] = [];

const UNBOUND = "\u0000";

const product = (choices: Pool[][][]) =>
  choices.reduce<Pool[][]>((combined, options) => combined.flatMap((pools) => options.map((option) => [...pools, ...option])), [[]]);

const asNode = (expression: Parsable) => (typeof expression === "string" ? parse(expression) : expression);

type Key = "name" | "resource";

const KEYS = ["name", "resource"] as const;

const keysOf = (step: Step): Key[] => KEYS.filter((key) => isVariable(step[key]));

const occurrences = (nodes: Node[]): Step[] => nodes.flatMap((node) => steps(node).map(([step]) => step)).filter((step) => keysOf(step).length);

export const variables = (nodes: Node[]): string[] => [...new Set(occurrences(nodes).flatMap((step) => keysOf(step).map((key) => step[key] as string)))].sort();

const loosened = (pattern: Step): Step => ({
  ...pattern,
  negated: false,
  body: null,
  name: isVariable(pattern.name) ? null : pattern.name,
  resource: isVariable(pattern.resource) ? null : pattern.resource,
});

function domain(name: string, nodes: Node[], run: Node): string[] {
  const found = new Set<string>([UNBOUND]);
  for (const pattern of occurrences(nodes)) {
    const test = tester(loosened(pattern));
    for (const key of keysOf(pattern).filter((each) => pattern[each] === name)) {
      for (const [step] of steps(run)) if (step[key] !== null && test(step)) found.add(step[key]);
    }
  }
  return [...found];
}

function required(node: Node): Step[] {
  switch (node.t) {
    case "step":
      return [...(node.negated ? [] : [node]), ...(node.body ? required(node.body) : [])];
    case "seq":
    case "par":
      return node.items.flatMap(required);
    case "repeat":
      return node.lo > 0 ? required(node.node) : [];
    default:
      return [];
  }
}

function tuples(pattern: Step, names: string[], run: Node): Binding[] {
  const test = tester(loosened(pattern));
  const keys = keysOf(pattern).filter((key) => names.includes(pattern[key] as string));
  const found = new Map<string, Binding>();
  for (const [step] of steps(run)) {
    if (!test(step)) continue;
    const binding: Binding = new Map();
    let consistent = true;
    for (const key of keys) {
      const [name, value] = [pattern[key] as string, step[key]];
      if (value === null || (binding.has(name) && binding.get(name) !== value)) consistent = false;
      else binding.set(name, value);
    }
    if (consistent) found.set(JSON.stringify([...binding]), binding);
  }
  return [...found.values()];
}

const compatible = (binding: Binding, other: Binding) => [...other].every(([name, value]) => (binding.get(name) ?? value) === value);

function assignments(names: string[], nodes: Node[], run: Node): Binding[] {
  return names.reduce<Binding[]>(
    (found, name) => {
      const options = domain(name, nodes, run);
      return found.flatMap((binding) => options.map((value) => new Map([...binding, [name, value]])));
    },
    [new Map()],
  );
}

export function bindings(names: string[], nodes: Node[], run: Node): Binding[] {
  let found: Binding[] = [new Map()];
  for (const pattern of nodes.flatMap(required).filter((step) => keysOf(step).some((key) => names.includes(step[key] as string)))) {
    const options = tuples(pattern, names, run);
    found = found.flatMap((binding) => options.filter((option) => compatible(binding, option)).map((option) => new Map([...binding, ...option])));
  }
  const rest = assignments(
    names.filter((name) => !found.some((binding) => binding.has(name))),
    nodes,
    run,
  );
  return found.flatMap((binding) => rest.map((more) => new Map([...binding, ...more])));
}

function bind(node: Node, binding: Binding): Node {
  if (!binding.size) return node;
  switch (node.t) {
    case "step":
      return bindStep(node, binding);
    case "repeat":
      return { ...node, node: bind(node.node, binding) };
    case "gap":
      return node;
    default:
      return { ...node, items: node.items.map((item) => bind(item, binding)) };
  }
}

export function bindStep(node: Step, binding: Binding): Step {
  const resolve = (value: string | null) => (isVariable(value) ? (binding.get(value) ?? value) : value);
  return { ...node, name: resolve(node.name), resource: resolve(node.resource), body: node.body && bind(node.body, binding) };
}

const bound = (spec: Node, run: Node) => bindings(variables([spec]), [spec], run).map((binding) => bind(spec, binding));

const assigned = (spec: Node, run: Node) => assignments(variables([spec]), [spec], run).map((binding) => bind(spec, binding));

const joins = (node: Node): boolean => node.t === "seq" || ((node.t === "repeat" || node.t === "alt") && children(node).some(joins));

export function find(run: Parsable, query: Parsable): Hit[] {
  const ground = trace(run);
  const isQuery = joins(asNode(query));
  const lists = [...new Matcher().sequences(ground, 0)];
  const reach = lists.map(({ items }) => items.map((_, start) => start));
  for (const pattern of bound(asNode(query), ground)) {
    const matcher = new Matcher(isQuery);
    lists.forEach(({ items }, k) =>
      items.forEach((_, start) => matcher.ends(pattern, items, start).forEach((end) => (reach[k][start] = Math.max(reach[k][start], end)))),
    );
  }
  const hits: Hit[] = [];
  for (const [k, { items, at }] of lists.entries()) {
    let start = 0;
    while (start < items.length) {
      const end = reach[k][start];
      if (end === start) {
        start += 1;
        continue;
      }
      const matched = sequence(items.slice(start, end));
      hits.push({ text: print(fold(matched)), steps: Array.from({ length: stepCount(matched) }, (_, offset) => at[start] + offset) });
      start = end;
    }
  }
  return hits;
}

export function deviation(run: Node, spec: Node, partial: boolean): number[] | null {
  const items = run.t === "seq" ? run.items : [run];
  let longest = -1;
  for (const each of assigned(spec, run)) {
    const matcher = new Matcher();
    if (!partial && matcher.full(each, run)) return null;
    if (matcher.viable(each, items, 0)) {
      if (partial) return null;
      longest = items.length;
      continue;
    }
    let [allowed, refused] = [0, items.length];
    while (refused - allowed > 1) {
      const middle = (allowed + refused) >> 1;
      if (new Matcher().viable(each, items.slice(0, middle), 0)) allowed = middle;
      else refused = middle;
    }
    longest = Math.max(longest, allowed);
  }
  if (longest >= items.length) return [];
  const from = placed(items, 0)[longest][1];
  return Array.from({ length: stepCount(items[longest]) }, (_, offset) => from + offset);
}

class Matcher {
  constructor(private readonly isQuery = false) {}

  private ids = new Map<object, number>();
  private lists = new WeakMap<Node, Node[]>();
  private memo = new Map<string, Set<number>>();
  private open = new Map<string, boolean>();
  private spreading = new WeakMap<Node, boolean>();

  items(node: Node): Node[] {
    return remember(this.lists, node, () => (node.t === "seq" ? node.items : [node]));
  }

  *sequences(node: Node, base: number): Generator<{ items: Node[]; at: number[] }> {
    const items = this.items(node);
    const at = placed(items, base).map(([, start]) => start);
    yield { items, at };
    for (const [k, item] of items.entries()) {
      if (item.t === "step" && item.body) yield* this.sequences(item.body, at[k] + 1);
      if (item.t !== "par") continue;
      let start = at[k];
      for (const branch of item.items) {
        yield* this.sequences(branch, start);
        start += stepCount(branch);
      }
    }
  }

  full(spec: Node, node: Node): boolean {
    const items = this.items(node);
    return this.ends(spec, items, 0).has(items.length);
  }

  ends(spec: Node, items: Node[], start: number): Set<number> {
    return remember(this.memo, `${this.id(spec)}:${this.id(items)}:${start}`, () => this.compute(spec, items, start));
  }

  viable(spec: Node, items: Node[], start: number): boolean {
    return remember(this.open, `${this.id(spec)}:${this.id(items)}:${start}`, () => this.prefix(spec, items, start));
  }

  private id(value: object): number {
    return remember(this.ids, value, () => this.ids.size);
  }

  private compute(spec: Node, items: Node[], start: number): Set<number> {
    const here = start < items.length ? items[start] : null;
    switch (spec.t) {
      case "step":
        return new Set(here && this.touches(spec, here) ? [start + 1] : []);
      case "gap":
        return new Set(Array.from({ length: items.length - start + 1 }, (_, k) => start + k));
      case "seq": {
        let positions = new Set([start]);
        for (const item of spec.items) positions = new Set([...positions].flatMap((position) => [...this.ends(item, items, position)]));
        return positions;
      }
      case "alt":
        return new Set(spec.items.flatMap((option) => [...this.ends(option, items, start)]));
      case "repeat":
        return spec.parallel ? this.copies(spec, items, start) : this.repeat(spec, items, start);
      case "par":
        return this.branches(spec, items, start);
    }
  }

  private prefix(spec: Node, items: Node[], start: number): boolean {
    if (start >= items.length) return true;
    const last = start + 1 === items.length;
    switch (spec.t) {
      case "step":
        return last && this.ends(spec, items, start).has(start + 1);
      case "gap":
        return true;
      case "seq": {
        let positions = new Set([start]);
        for (const item of spec.items) {
          if ([...positions].some((position) => this.viable(item, items, position))) return true;
          positions = new Set([...positions].flatMap((position) => [...this.ends(item, items, position)]));
        }
        return positions.has(items.length);
      }
      case "alt":
        return spec.items.some((option) => this.viable(option, items, start));
      case "repeat":
        return spec.parallel ? this.openCopies(spec, items, start, last) : this.openRounds(spec, items, start);
      case "par":
        return spec.items.some((item, k) => this.alone(spec.items, k) && this.viable(item, items, start)) || (last && this.spread(spec, items[start]));
    }
  }

  private openRounds(spec: Repeat, items: Node[], start: number): boolean {
    const seen = new Set([start]);
    let frontier = [start];
    for (let rounds = 0; frontier.length; rounds += 1) {
      if (frontier.includes(items.length)) return true;
      if (spec.hi !== null && rounds >= spec.hi) return false;
      if (frontier.some((position) => this.viable(spec.node, items, position))) return true;
      frontier = [...new Set(frontier.flatMap((position) => [...this.ends(spec.node, items, position)]))].filter((end) => !seen.has(end));
      frontier.forEach((end) => seen.add(end));
    }
    return false;
  }

  private openCopies(spec: Repeat, items: Node[], start: number, last: boolean): boolean {
    const single = spec.hi !== 0 && (spec.lo <= 1 || this.nullable(spec.node)) && this.viable(spec.node, items, start);
    return single || (last && this.spread(spec, items[start]));
  }

  private repeat(spec: Repeat, items: Node[], start: number): Set<number> {
    const reached = new Set(spec.lo === 0 ? [start] : []);
    let frontier = new Set([start]);
    const limit = spec.hi ?? items.length - start + spec.lo + 1;
    for (let rounds = 1; rounds <= limit; rounds += 1) {
      frontier = new Set([...frontier].flatMap((position) => [...this.ends(spec.node, items, position)]));
      if (!frontier.size || (rounds > spec.lo && [...frontier].every((end) => reached.has(end)))) break;
      if (rounds >= spec.lo) frontier.forEach((end) => reached.add(end));
    }
    return reached;
  }

  private copies(spec: Repeat, items: Node[], start: number): Set<number> {
    const empty = this.nullable(spec.node);
    const ends = new Set<number>(spec.lo === 0 || empty ? [start] : []);
    if (spec.hi !== 0 && (spec.lo <= 1 || empty)) this.ends(spec.node, items, start).forEach((end) => ends.add(end));
    if (this.spread(spec, items[start])) ends.add(start + 1);
    return ends;
  }

  private branches(spec: List, items: Node[], start: number): Set<number> {
    const ends = new Set<number>(spec.items.every((item) => this.nullable(item)) ? [start] : []);
    spec.items.forEach((item, k) => {
      if (this.alone(spec.items, k)) this.ends(item, items, start).forEach((end) => ends.add(end));
    });
    if (this.spread(spec, items[start])) ends.add(start + 1);
    return ends;
  }

  private spread(spec: Node, here: Node | undefined): boolean {
    if (here?.t !== "par") return false;
    return this.layouts(spec, here.items.length).some((pools) => this.assign(pools, here.items));
  }

  private nullable(spec: Node): boolean {
    return this.ends(spec, NOTHING, 0).has(0);
  }

  private alone(items: Node[], k: number): boolean {
    return items.every((other, j) => j === k || this.nullable(other));
  }

  private spreads(spec: Node): boolean {
    return remember(this.spreading, spec, () => {
      switch (spec.t) {
        case "step":
          return false;
        case "par":
        case "gap":
          return true;
        case "alt":
          return spec.items.some((option) => this.spreads(option));
        case "seq":
          return spec.items.some((item, k) => this.spreads(item) && this.alone(spec.items, k));
        case "repeat":
          if (spec.hi === 0) return false;
          if (spec.parallel) return spec.hi === null || spec.hi > 1 || this.spreads(spec.node);
          return this.spreads(spec.node) && (spec.lo <= 1 || this.nullable(spec.node));
      }
    });
  }

  private layouts(spec: Node, n: number): Pool[][] {
    const single = [[{ node: spec, lo: 1, hi: 1 }]];
    if (!this.spreads(spec)) return single;
    switch (spec.t) {
      case "gap":
        return [[{ node: spec, lo: 0, hi: null }]];
      case "par":
        return product(spec.items.map((item) => this.layouts(item, n)));
      case "alt":
        return spec.items.flatMap((option) => this.layouts(option, n));
      case "seq":
        return [...single, ...spec.items.flatMap((item, k) => (this.alone(spec.items, k) ? this.layouts(item, n) : []))];
      case "repeat":
        return spec.parallel ? this.scaled(spec, n) : [...single, ...this.layouts(spec.node, n)];
      default:
        return single;
    }
  }

  private scaled(spec: Repeat, n: number): Pool[][] {
    if (!this.spreads(spec.node)) return [[{ node: spec.node, lo: spec.lo, hi: spec.hi }]];
    const options = this.layouts(spec.node, n);
    const least = this.nullable(spec.node) ? 0 : spec.lo;
    const most = Math.min(spec.hi ?? n, n);
    const found = new Map<string, Pool[]>();
    let reached = new Map<string, Pool[]>([["", []]]);
    for (let copies = 0; copies <= most && reached.size; copies += 1) {
      if (copies >= least) reached.forEach((pools, key) => found.set(key, pools));
      const next = new Map<string, Pool[]>();
      for (const pools of reached.values()) {
        for (const option of options) {
          const merged = this.merge([...pools, ...option], n);
          if (merged) next.set(this.key(merged), merged);
        }
      }
      reached = next;
    }
    return [...found.values()];
  }

  private merge(pools: Pool[], n: number): Pool[] | null {
    const merged = new Map<Node, Pool>();
    for (const { node, lo, hi } of pools) {
      const held = merged.get(node) ?? { node, lo: 0, hi: 0 };
      merged.set(node, { node, lo: held.lo + lo, hi: Math.min((held.hi ?? 0) + (hi ?? n), n) });
    }
    const least = [...merged.values()].reduce((total, pool) => total + (this.nullable(pool.node) ? 0 : pool.lo), 0);
    return least > n ? null : [...merged.values()];
  }

  private key(pools: Pool[]): string {
    return pools
      .map(({ node, lo, hi }) => `${this.id(node)}:${lo}:${hi}`)
      .sort()
      .join(" ");
  }

  private assign(pools: Pool[], branches: Node[]): boolean {
    const lows = pools.map((pool) => (this.nullable(pool.node) ? 0 : pool.lo));
    const highs = pools.map((pool) => Math.min(pool.hi ?? branches.length, branches.length));
    const fits = branches.map((branch) => pools.flatMap((pool, k) => (this.full(pool.node, branch) ? [k] : [])));
    const owner: (number | null)[] = branches.map(() => null);
    const taken = pools.map(() => 0);
    const seat = (branch: number, caps: number[], seen: Set<number>): boolean => {
      for (const pool of fits[branch]) {
        if (seen.has(pool)) continue;
        seen.add(pool);
        if (taken[pool] < caps[pool] || owner.some((held, other) => held === pool && seat(other, caps, seen))) {
          const previous = owner[branch];
          if (previous !== null) taken[previous] -= 1;
          owner[branch] = pool;
          taken[pool] += 1;
          return true;
        }
      }
      return false;
    };
    branches.forEach((_, branch) => seat(branch, lows, new Set()));
    if (taken.some((count, k) => count < lows[k])) return false;
    return branches.every((_, branch) => owner[branch] !== null || seat(branch, highs, new Set()));
  }

  private touches(spec: Step, node: Node): boolean {
    if (node.t === "step") return this.step(spec, node);
    if (!this.isQuery || node.t !== "par") return false;
    const own = node.items.flatMap((branch) => this.items(branch)).filter((item): item is Step => item.t === "step");
    return spec.negated ? own.every((item) => this.step(spec, item)) : own.some((item) => this.step(spec, item));
  }

  step(spec: Step, node: Step): boolean {
    const matched =
      (spec.actor === ANY || spec.actor === node.actor) &&
      (spec.name === null || spec.name === node.name) &&
      (spec.resource === null || spec.resource === node.resource) &&
      (node.failed ? !spec.passed : !spec.failed) &&
      (spec.sig === null || covers(spec.sig, node.sig)) &&
      (spec.body === null || (node.body !== null && this.full(spec.body, node.body)));
    return matched !== spec.negated;
  }
}

export function tester(spec: Step): (node: Step) => boolean {
  const matcher = new Matcher();
  return (node) => matcher.step(spec, node);
}

const fits = (rep: Rep, other: Rep) => rep.role === other.role && (rep.medium === null || rep.medium === other.medium) && (other.many || !rep.many);
const subset = (wanted: Rep[], given: Rep[]) => wanted.every((rep) => given.some((other) => fits(rep, other)));
const covers = (spec: Sig, sig: Sig | null) => sig !== null && subset(spec.inputs, sig.inputs) && subset(spec.outputs, sig.outputs);
