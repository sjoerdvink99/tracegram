import type { Clause, Node, Policy, Step } from "./ast";
import { bindStep, bindings, deviation, find, tester, variables } from "./match";
import { parsePolicy } from "./parse";
import { printClause } from "./print";
import { related } from "./order";
import { trace } from "./trace";

export type Violation = { clause: string; steps: number[] };

export type CheckOptions = { partial?: boolean };

const asPolicy = (policy: string | Policy) => (typeof policy === "string" ? parsePolicy(policy) : policy);

export function check(run: string | Node, policy: string | Policy, { partial = false }: CheckOptions = {}): Violation[] {
  const ground = typeof run === "string" ? trace(run) : run;
  return asPolicy(policy).flatMap((clause) => {
    const text = printClause(clause);
    return broken(ground, clause, partial).map((positions) => ({ clause: text, steps: positions }));
  });
}

function broken(run: Node, clause: Clause, partial: boolean): number[][] {
  switch (clause.t) {
    case "design": {
      const found = deviation(run, clause.process, partial);
      return found ? [found] : [];
    }
    case "absent":
      return find(run, clause.pattern).map((hit) => hit.steps);
    case "rule":
      if (partial && clause.every && clause.order !== "after") return [];
      return unique(ruled(run, clause));
  }
}

function ruled(run: Node, clause: Extract<Clause, { t: "rule" }>): number[][] {
  const own = variables([clause.left]);
  const extra = variables([clause.right]).filter((name) => !own.includes(name));
  const more = bindings(extra, [clause.right], run);
  return bindings(own, [clause.left], run).flatMap((binding) => {
    const left = tester(bindStep(clause.left, binding));
    const rights = more.map((each) => tester(bindStep(clause.right, new Map([...binding, ...each]))));
    const right = (step: Step) => rights.some((test) => test(step));
    return [...related(run, left, right, clause.order)].flatMap(([position, witness]) => {
      if (clause.every) return witness === null ? [[position]] : [];
      return witness === null ? [] : [[position, witness].sort((a, b) => a - b)];
    });
  });
}

function unique(found: number[][]): number[][] {
  const seen = new Set<string>();
  return found
    .filter((positions) => {
      const key = positions.join(",");
      return !seen.has(key) && Boolean(seen.add(key));
    })
    .sort((a, b) => a[0] - b[0] || (a[1] ?? -1) - (b[1] ?? -1));
}
