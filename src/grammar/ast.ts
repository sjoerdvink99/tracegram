import { remember } from "../collections";

export const ACTORS = ["model", "tool", "agent", "human", "code"] as const;
export const ANY = "_";

export type Actor = (typeof ACTORS)[number] | typeof ANY;

export type Rep = { role: string; medium: string | null; many: boolean };
export type Sig = { inputs: Rep[]; outputs: Rep[] };

export type Step = {
  t: "step";
  actor: Actor;
  name: string | null;
  resource: string | null;
  sig: Sig | null;
  body: Node | null;
  failed: boolean;
  passed: boolean;
  negated: boolean;
};

export type List = { t: "seq" | "par" | "alt"; items: Node[] };
export type Repeat = { t: "repeat"; node: Node; lo: number; hi: number | null; parallel: boolean };
export type Gap = { t: "gap" };
export type Node = Step | List | Repeat | Gap;

export const ORDERS = ["after", "before", "with"] as const;
export type Order = (typeof ORDERS)[number];

export type Clause = { t: "design"; process: Node } | { t: "absent"; pattern: Node } | { t: "rule"; every: boolean; left: Step; order: Order; right: Step };
export type Policy = Clause[];

export const EMPTY: List = { t: "seq", items: [] };
export const GAP: Gap = { t: "gap" };

export const MAX_DEPTH = 64;
export const MAX_STEPS = 100_000;
export const MAX_CLAUSES = 1_000;

export const isVariable = (key: string | null): key is string => key !== null && key.startsWith("$");

export function step(actor: Actor, fields: Partial<Omit<Step, "t" | "actor">> = {}): Step {
  return { t: "step", actor, name: null, resource: null, sig: null, body: null, failed: false, passed: false, negated: false, ...fields };
}

const isEmpty = (node: Node) => node.t === "seq" && node.items.length === 0;
const flatten = (t: List["t"], nodes: Node[]) => nodes.flatMap((node) => (node.t === t ? node.items : [node]));

export function sequence(nodes: Node[]): Node {
  const items = flatten("seq", nodes);
  if (!items.length) return EMPTY;
  return items.length === 1 ? items[0] : { t: "seq", items };
}

export function parallel(nodes: Node[]): Node {
  const items = flatten(
    "par",
    nodes.filter((node) => !isEmpty(node)),
  );
  if (!items.length) return EMPTY;
  return items.length === 1 ? items[0] : { t: "par", items };
}

export function choice(nodes: Node[]): Node {
  const items = flatten("alt", nodes);
  return items.length === 1 ? items[0] : { t: "alt", items };
}

export function repeat(node: Node, lo: number, hi: number | null, inParallel = false): Repeat {
  return { t: "repeat", node, lo, hi, parallel: inParallel };
}

export function children(node: Node): Node[] {
  switch (node.t) {
    case "step":
      return node.body ? [node.body] : [];
    case "repeat":
      return [node.node];
    case "gap":
      return [];
    default:
      return node.items;
  }
}

const COUNTS = new WeakMap<Node, number>();

export const stepCount = (node: Node): number =>
  remember(COUNTS, node, () => (node.t === "step" ? 1 : 0) + children(node).reduce((total, child) => total + stepCount(child), 0));

export function placed(items: Node[], base: number): [Node, number][] {
  let at = base;
  return items.map((item) => {
    const start = at;
    at += stepCount(item);
    return [item, start];
  });
}

export function steps(node: Node, depth = 0, found: [Step, number][] = []): [Step, number][] {
  if (node.t === "step") found.push([node, depth]);
  for (const child of children(node)) steps(child, node.t === "step" ? depth + 1 : depth, found);
  return found;
}
