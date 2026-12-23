import { ANY, MAX_STEPS, isVariable, parallel, sequence, type Node } from "./ast";
import { parse } from "./parse";
import { print } from "./print";

export class TraceError extends Error {
  name = "TraceError";
}

function ordered(node: Node): Node {
  if (node.t !== "par") return node;
  const keyed = node.items.map((item) => [print(item), item] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return { ...node, items: keyed.map(([, item]) => item) };
}

function size(node: Node): number {
  switch (node.t) {
    case "step":
      if (node.actor === ANY) throw new TraceError("a trace cannot contain the wildcard '_'");
      if (node.negated) throw new TraceError(`a trace cannot contain a negated step: ${print(node)}`);
      if (node.passed) throw new TraceError(`a trace marks failures only, so it cannot contain '~!': ${print(node)}`);
      if (isVariable(node.name) || isVariable(node.resource)) throw new TraceError(`a trace cannot contain a variable: ${print(node)}`);
      return 1 + (node.body ? size(node.body) : 0);
    case "seq":
    case "par":
      return node.items.reduce((total, item) => total + size(item), 0);
    case "repeat":
      if (node.lo !== node.hi) break;
      return node.lo && node.lo * size(node.node);
    case "gap":
      throw new TraceError("a trace cannot contain '...'");
  }
  throw new TraceError(`a trace has no choice or open repetition: ${print(node)}`);
}

function ground(node: Node): Node {
  if (size(node) > MAX_STEPS) throw new TraceError(`a trace has at most ${MAX_STEPS} steps`);
  return expand(node);
}

function expand(node: Node): Node {
  switch (node.t) {
    case "step":
      return node.body ? { ...node, body: expand(node.body) } : node;
    case "seq":
      return sequence(node.items.map(expand));
    case "par":
      return ordered(parallel(node.items.map(expand)));
    case "repeat": {
      const copies = Array.from({ length: node.lo }, () => expand(node.node));
      return node.parallel ? ordered(parallel(copies)) : sequence(copies);
    }
    default:
      throw new TraceError(`a trace has no choice: ${print(node)}`);
  }
}

export function trace(process: string | Node): Node {
  if (typeof process === "string") return ground(parse(process));
  if (typeof process !== "object" || process === null) {
    throw new TypeError(`trace expects an expression string or a Node, found ${process === null ? "null" : typeof process}`);
  }
  return ground(process);
}

export function isGround(node: Node): boolean {
  try {
    return size(node) <= MAX_STEPS;
  } catch {
    return false;
  }
}
