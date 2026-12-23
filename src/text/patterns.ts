import found from "../../grammar/patterns.json";
import { steps, type Clause, type Node, type Step } from "../grammar/ast";
import { check, type CheckOptions } from "../grammar/check";
import { find, type Hit } from "../grammar/match";
import { parsePolicy } from "../grammar/parse";
import { label } from "../grammar/print";

export type Pattern = { name: string; policy: string; together: boolean; advice?: string };

export const PATTERNS: Pattern[] = found.problems;

const RECOVERY = parsePolicy(found.recovery);

export function failures(run: Node): { step: Step; isRecovered: boolean }[] {
  const all = steps(run).map(([step]) => step);
  if (!all.some((step) => step.failed && step.actor === "tool")) return [];
  const left = new Set(check(run, RECOVERY).flatMap((violation) => violation.steps));
  return all.flatMap((step, position) => (step.failed && step.actor === "tool" ? [{ step, isRecovered: !left.has(position) }] : []));
}

export function matches(run: Node, text: string, options: CheckOptions = {}): Hit[] {
  const policy = parsePolicy(text);
  const [only] = policy;
  if (policy.length === 1 && only.t === "design") return find(run, only.process);
  return policy.flatMap((clause) => broken(run, clause, options));
}

export function broken(run: Node, clause: Clause, options: CheckOptions = {}): Hit[] {
  if (clause.t === "absent") return find(run, clause.pattern);
  const all = steps(run).map(([step]) => step);
  return check(run, [clause], options).map(({ steps: positions }) => ({
    text: proof(
      clause,
      positions.map((position) => all[position]),
    ),
    steps: positions,
  }));
}

function proof(clause: Clause, witnesses: Step[]): string {
  if (!witnesses.length) return "ends before the design does";
  if (clause.t === "design") return `leaves the design at ${label(witnesses[0])}`;
  return witnesses.map(label).join(clause.t === "rule" && clause.order === "with" ? " || " : " -> ... -> ");
}
