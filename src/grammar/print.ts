import type { Clause, Node, Rep, Repeat, Sig, Step } from "./ast";

const IDENTIFIER = /^\$?[A-Za-z_][A-Za-z0-9_]*$/;

const rep = ({ role, medium, many }: Rep) => `${role}${medium ? `:${medium}` : ""}${many ? "[]" : ""}`;

function signature({ inputs, outputs }: Sig): string {
  const parts = [inputs.map(rep).join(", "), outputs.length ? `=> ${outputs.map(rep).join(", ")}` : ""];
  return `(${parts.filter(Boolean).join(" ")})`;
}

export const key = (value: string) => (IDENTIFIER.test(value) ? value : JSON.stringify(value));

const head = (node: Step) =>
  `${node.negated ? "~" : ""}${node.actor}${node.name ? `.${key(node.name)}` : ""}${node.resource ? `@${key(node.resource)}` : ""}${node.sig ? signature(node.sig) : ""}`;

const outcome = ({ failed, passed }: Step) => (failed ? "!" : passed ? "~!" : "");

export const label = (node: Step) => head(node) + outcome(node);

function bound({ lo, hi, parallel }: Repeat): string {
  if (parallel) {
    if (lo === 0 && hi === null) return "[]";
    return lo === hi ? `[${lo}]` : `[${lo},${hi ?? ""}]`;
  }
  if (lo === 0 && hi === null) return "*";
  if (lo === 1 && hi === null) return "+";
  if (lo === 0 && hi === 1) return "?";
  return lo === hi ? `{${lo}}` : `{${lo},${hi ?? ""}}`;
}

const OPERATORS = { seq: " -> ", par: " || ", alt: " | " } as const;

export function print(node: Node): string {
  switch (node.t) {
    case "step":
      return node.body ? `${head(node)}{ ${print(node.body)} }${outcome(node)}` : label(node);
    case "repeat":
      return (node.node.t === "gap" ? "(...)" : wrapped(node.node)) + bound(node);
    case "gap":
      return "...";
    default:
      return node.items.map(wrapped).join(OPERATORS[node.t]);
  }
}

const wrapped = (node: Node) => (node.t === "seq" || node.t === "par" || node.t === "alt" ? `(${print(node)})` : print(node));

export function printClause(clause: Clause): string {
  switch (clause.t) {
    case "design":
      return print(clause.process);
    case "absent":
      return `no ${print(clause.pattern)}`;
    case "rule":
      return `${clause.every ? "every" : "no"} ${print(clause.left)} ${clause.order} ${print(clause.right)}`;
  }
}
