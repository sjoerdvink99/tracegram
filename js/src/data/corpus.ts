import { remember } from "../collections";
import { steps as stepsOf, type Node } from "../grammar/ast";
import { check } from "../grammar/check";
import { find } from "../grammar/match";
import { parse, parsePolicy } from "../grammar/parse";
import { trace } from "../grammar/trace";
import type { InlineData, Mapping, Sourced, Transform } from "../spec";
import { orderOf } from "../standards/mapping";
import { traced } from "../standards/read";
import type { TracedRun } from "../standards/runs";
import { tables, type Tables } from "./tables";
import { filtered } from "./transform";

export type Corpus = { groups: string[]; runs: TracedRun[]; tables: Tables };

const read = new WeakMap<InlineData, Map<string, Corpus>>();

const NONE: InlineData = { values: [] };

export function corpus({ data, transform = [], trace: how = {} }: Sourced): Corpus {
  const inline = data && "values" in data ? data : NONE;
  return remember(
    remember(read, inline, () => new Map()),
    JSON.stringify([transform, how]),
    () => load(inline, transform, how),
  );
}

function load({ values, format }: InlineData, transform: Transform[], how: Mapping): Corpus {
  const runs = traced(filtered(values, transform), format, how);
  const groups = how.group === undefined ? ["runs"] : [...new Set([...orderOf(how), ...runs.map((run) => run.group ?? "runs")])];
  return { groups, runs, tables: tables(runs) };
}

export type Marking = { label: string; steps: (run: Node) => number[] };

export function marking(spec: { highlight?: unknown; policy?: string }): Marking | null {
  if (typeof spec.policy === "string") {
    const policy = parsePolicy(spec.policy);
    const last = (run: Node) => [Math.max(0, stepsOf(run).length - 1)];
    return {
      label: `runs breaking ${spec.policy}`,
      steps: (run) => check(run, policy).flatMap((violation) => (violation.steps.length ? violation.steps : last(run))),
    };
  }
  if (typeof spec.highlight !== "string") return null;
  const query = parse(spec.highlight);
  return { label: `runs matching ${spec.highlight}`, steps: (run) => find(run, query).flatMap((hit) => hit.steps) };
}

export function hits({ runs, tables: { runs: rows } }: Corpus, marked: Marking): Map<number, number[]> {
  const found = new Map<number, number[]>();
  rows.forEach(({ full }, index) => {
    if (!found.has(full)) found.set(full, [...new Set(marked.steps(trace(runs[index].process)))]);
  });
  return found;
}

export function matching(data: Corpus, marked: Marking): string[] {
  const found = hits(data, marked);
  return data.tables.runs.filter((row) => found.get(row.full)?.length).map((row) => row.id);
}
