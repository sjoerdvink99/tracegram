import { remember } from "../collections";
import { steps, type Node, type Order, type Step } from "./ast";

type Test = (step: Step) => boolean;
type Witness = number | null;

export function related(run: Node, left: Test, right: Test, order: Order): Map<number, Witness> {
  const sizes = new WeakMap<Node, number>();
  const size = (node: Node) => remember(sizes, node, () => steps(node).length);
  const found = new Map<number, Witness>();

  const first = (node: Node, base: number): Witness => {
    if (node.t === "step") return right(node) ? base : node.body ? first(node.body, base + 1) : null;
    if (node.t !== "seq" && node.t !== "par") return null;
    let at = base;
    for (const item of node.items) {
      const hit = first(item, at);
      if (hit !== null) return hit;
      at += size(item);
    }
    return null;
  };

  const placed = (items: Node[], base: number) => {
    let at = base;
    return items.map((item) => {
      const start = at;
      at += size(item);
      return [item, start] as const;
    });
  };

  const earlier = (node: Node, base: number, seen: Witness): void => {
    if (node.t === "step") {
      if (left(node)) found.set(base, seen);
      if (node.body) earlier(node.body, base + 1, seen ?? (right(node) ? base : null));
      return;
    }
    if (node.t !== "seq" && node.t !== "par") return;
    let carried = seen;
    for (const [item, at] of placed(node.items, base)) {
      earlier(item, at, node.t === "seq" ? carried : seen);
      if (node.t === "seq") carried = carried ?? first(item, at);
    }
  };

  const later = (node: Node, base: number, ahead: Witness): void => {
    if (node.t === "step") {
      if (left(node)) found.set(base, (node.body ? first(node.body, base + 1) : null) ?? ahead);
      if (node.body) later(node.body, base + 1, ahead);
      return;
    }
    if (node.t !== "seq" && node.t !== "par") return;
    let carried = ahead;
    for (const [item, at] of placed(node.items, base).reverse()) {
      later(item, at, node.t === "seq" ? carried : ahead);
      if (node.t === "seq") carried = first(item, at) ?? carried;
    }
  };

  const beside = (node: Node, base: number, alongside: Witness): void => {
    if (node.t === "step") {
      if (left(node)) found.set(base, alongside);
      if (node.body) beside(node.body, base + 1, alongside);
      return;
    }
    if (node.t === "seq") placed(node.items, base).forEach(([item, at]) => beside(item, at, alongside));
    if (node.t !== "par") return;
    const branches = placed(node.items, base);
    const hits = branches.map(([item, at]) => first(item, at));
    branches.forEach(([item, at], k) => beside(item, at, alongside ?? hits.find((hit, j) => j !== k && hit !== null) ?? null));
  };

  const walk = { after: earlier, before: later, with: beside }[order];
  walk(run, 0, null);
  return found;
}
